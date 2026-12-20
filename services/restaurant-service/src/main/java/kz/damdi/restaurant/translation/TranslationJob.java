package kz.damdi.restaurant.translation;

import java.time.Instant;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class TranslationJob {
    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final TranslationProvider provider;
    private final Languages languages;
    private final int limit;
    private int failures;
    private Instant resume = Instant.MIN;

    TranslationJob(JdbcClient db, TransactionTemplate tx, TranslationProvider provider, Languages languages,
                   @Value("${TRANSLATION_FIELDS_PER_MINUTE:60}") int limit) {
        this.db = db;
        this.tx = tx;
        this.provider = provider;
        this.languages = languages;
        if (limit < 1) throw new IllegalArgumentException("TRANSLATION_FIELDS_PER_MINUTE must be positive");
        this.limit = limit;
    }

    // Backfill existing menus and newly configured languages, including after manual-only operation.
    @Scheduled(fixedDelay = 5000)
    void discover() {
        if (provider == TranslationProvider.NONE) return;
        // A replica can die during its final lease. Do not start a sixth delivery.
        db.sql("""
            UPDATE content_translations SET status='FAILED',last_error_kind='LEASE_EXPIRED',
              due=null,lease=null,updated_at=now()
            WHERE origin='AUTO' AND attempts>=5 AND due<=now()
            """).update();
        db.sql("""
            INSERT INTO content_translations(restaurant_id,entity_type,entity_id,field,lang,source_hash)
            SELECT s.restaurant_id,s.entity_type,s.entity_id,s.field,l.lang,s.hash
            FROM translation_sources s CROSS JOIN unnest(string_to_array(?,',')) l(lang)
            WHERE l.lang<>s.source_language AND trim(source_text)<>''
              AND NOT EXISTS (SELECT FROM content_translations t
                WHERE (t.entity_type,t.entity_id,t.field,t.lang)=(s.entity_type,s.entity_id,s.field,l.lang))
            LIMIT 500 ON CONFLICT DO NOTHING
            """).param(String.join(",", languages.supported())).update();
    }

    record Work(long id, UUID restaurantId, String sourceText, String sourceLanguage, String lang,
                String hash, int attempts, UUID token) {}

    Work claim() {
        var work = db.sql("""
            SELECT t.id,t.restaurant_id,s.source_text,s.source_language,t.lang,s.hash,t.attempts,gen_random_uuid() token
            FROM content_translations t JOIN translation_sources s USING(entity_type,entity_id,field,restaurant_id)
            WHERE t.origin='AUTO' AND due<=now() AND t.attempts<5 AND trim(source_text)<>'' AND t.lang IN (:langs)
              AND NOT EXISTS (SELECT FROM translation_quota q WHERE q.restaurant_id=t.restaurant_id
                AND minute=date_trunc('minute',now()) AND used>=:limit)
            ORDER BY due,t.id LIMIT 1 FOR UPDATE OF t SKIP LOCKED
            """).param("langs", languages.supported()).param("limit", limit).query(Work.class).optional().orElse(null);
        if (work == null) return null;
        int taken = db.sql("""
            INSERT INTO translation_quota VALUES (?,date_trunc('minute',now()),1)
            ON CONFLICT(restaurant_id) DO UPDATE SET minute=excluded.minute,
                used=CASE WHEN translation_quota.minute=excluded.minute THEN translation_quota.used+1 ELSE 1 END
            WHERE translation_quota.minute<>excluded.minute OR translation_quota.used<?
            """).params(work.restaurantId(), limit).update();
        if (taken == 0) return null;
        db.sql("""
            UPDATE content_translations SET lease=?, source_hash=?, attempts=attempts+1,
                status='PENDING',due=now()+interval '45 seconds' WHERE id=?
            """).params(work.token(), work.hash(), work.id()).update();
        return work;
    }

    void finish(Work work, TranslationProvider.Result answer) {
        boolean retry = answer.retryable() && work.attempts() < 4;
        db.sql("""
            UPDATE content_translations SET value=?,status=?,last_error_kind=?,lease=null,updated_at=now(),
              due=CASE WHEN ? THEN now()+make_interval(secs=>?) END
            WHERE id=? AND origin='AUTO' AND source_hash=? AND lease=?
            """).params(answer.text(), answer.error() == null ? "OK" : "FAILED", answer.error(),
                retry, 15 << Math.min(work.attempts(), 4), work.id(), work.hash(), work.token()).update();
    }

    @Scheduled(fixedDelay = 200)
    void run() {
        if (provider == TranslationProvider.NONE || Instant.now().isBefore(resume)) return;
        Work work = tx.execute(status -> claim());
        if (work == null) return;
        var answer = provider.translate(work.sourceText(), work.sourceLanguage(), work.lang());
        if (answer.error() == null) failures = 0;
        else if (++failures >= 3 || "AUTH".equals(answer.error())) resume = Instant.now().plusSeconds(60);
        finish(work, answer);
    }
}
