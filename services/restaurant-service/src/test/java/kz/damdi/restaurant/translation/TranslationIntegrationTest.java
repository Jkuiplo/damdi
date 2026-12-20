package kz.damdi.restaurant.translation;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import kz.damdi.restaurant.audit.AuditAction;
import java.util.*;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.api.ApiException;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.*;
import kz.damdi.restaurant.config.CurrentUser;
import org.springframework.transaction.support.*;
import org.testcontainers.junit.jupiter.*;
import org.testcontainers.postgresql.PostgreSQLContainer;

@Testcontainers
class TranslationIntegrationTest {
    @Container static PostgreSQLContainer pg = new PostgreSQLContainer("postgres:17-alpine");

    @Test void devCatalogueHasCompleteOfflineTranslations() {
        var ds = new DriverManagerDataSource(pg.getJdbcUrl(),
            pg.getUsername(), pg.getPassword());
        ds.setSchema("dev_catalog");
        var flyway = Flyway.configure().dataSource(ds).schemas("dev_catalog")
            .locations("classpath:db/migration", "classpath:db/seed")
            .placeholders(Map.of("sourceLanguage", "ru")).load();
        flyway.migrate();
        assertThat(flyway.migrate().migrationsExecuted).isZero();
        var db = JdbcClient.create(ds);
        assertThat(db.sql("SELECT count(*) FROM restaurants WHERE cuisine='Японская кухня'")
            .query(Integer.class).single()).isEqualTo(2);
        assertThat(db.sql("""
            SELECT count(*) FROM translation_sources s
            CROSS JOIN (VALUES ('kk'), ('en')) v(lang)
            LEFT JOIN content_translations t ON t.entity_type=s.entity_type AND t.entity_id=s.entity_id
              AND t.field=s.field AND t.lang=v.lang AND t.status='OK' AND t.due IS NULL
              AND t.source_hash=s.hash AND trim(t.value)<>'' AND t.value<>s.source_text||' ['||v.lang||']'
            WHERE trim(s.source_text)<>'' AND (s.source_language<>'ru' OR t.id IS NULL)
            """).query(Integer.class).single()).isZero();
    }

    @Test void locksRacesAndRetry() throws Exception {
        var ds = new DriverManagerDataSource(pg.getJdbcUrl(), pg.getUsername(), pg.getPassword());
        Flyway.configure().dataSource(ds).placeholders(Map.of("sourceLanguage","ru")).load().migrate();
        var db = JdbcClient.create(ds);
        var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        var langs = new Languages(List.of("ru","kk","en"),"ru");
        var rid = UUID.randomUUID();
        db.sql("insert into restaurants(id,name,cuisine,address,lat,lng) values (?,'A','X','X',0,0)").param(rid).update();
        TranslationProvider provider = (text, from, to) -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            return TranslationProvider.Result.failed("HTTP_503", true);
        };
        var job = new TranslationJob(db, tx, provider, langs, 60);
        job.discover();
        job.discover();
        TranslationJob.Work first;
        try (var connection = ds.getConnection()) {
            connection.setAutoCommit(false);
            var rows = connection.createStatement().executeQuery("select id from content_translations order by id limit 1 for update");
            rows.next();
            first = tx.execute(s -> job.claim());
            assertThat(first.id()).isNotEqualTo(rows.getLong(1));
            connection.rollback();
        }
        var second = tx.execute(s -> job.claim());
        assertThat(tx.<TranslationJob.Work>execute(s -> job.claim())).isNull();
        // A second replica cannot consume a field past this restaurant's allowance.
        db.sql("update content_translations set due=now() where id=?").param(first.id()).update();
        var limited = new TranslationJob(db, tx, provider, langs, 1);
        assertThat(tx.<TranslationJob.Work>execute(s -> limited.claim())).isNull();
        var audit = mock(AuditService.class);
        var api = new TranslationService(db,langs,provider,audit);
        var actor = new CurrentUser(UUID.randomUUID(), "RESTAURANT_OWNER", rid);
        var edit = new TranslationDto.Edit("RESTAURANT",rid,"name",first.lang(),"Mine",false);
        assertThatThrownBy(() -> api.edit(UUID.randomUUID(),edit,actor)).isInstanceOf(ApiException.class);
        tx.executeWithoutResult(s -> api.edit(rid,edit,actor));
        assertThatThrownBy(() -> api.read(UUID.randomUUID(),actor)).isInstanceOf(ApiException.class);
        verify(audit).record(actor, AuditAction.TRANSLATION_UPDATED, "RESTAURANT", rid, rid,
            Map.of("fields", List.of("name"), "language", first.lang()));
        job.finish(first,TranslationProvider.Result.ok("late"));
        db.sql("update restaurants set name='A'").update();
        assertThat(api.read(rid,actor).fields()).noneMatch(TranslationDto.Field::review);
        db.sql("update restaurants set name='B'").update();
        job.finish(second,TranslationProvider.Result.ok("old"));
        assertThat(api.read(rid,actor).fields()).anyMatch(f -> f.review() && "Mine".equals(f.value()))
            .anyMatch(f -> "PENDING".equals(f.status()) && f.value()==null);
        job.run();
        assertThat(db.sql("select status from content_translations where origin='AUTO'").query(String.class).single()).isEqualTo("FAILED");
        for (int i=0;i<3;i++) {
            db.sql("update content_translations set due=now() where origin='AUTO'").update();
            job.run();
        }
        assertThat(db.sql("select attempts from content_translations where origin='AUTO'").query(Integer.class).single()).isEqualTo(3);
        var reset = new TranslationDto.Edit("RESTAURANT",rid,"name",first.lang(),null,true);
        var disabled = new TranslationService(db,langs,TranslationProvider.NONE,mock(AuditService.class));
        assertThatThrownBy(() -> disabled.edit(rid,reset,actor)).isInstanceOf(ApiException.class);
        assertThat(disabled.read(rid,actor).automatic()).isFalse();
        tx.executeWithoutResult(s -> api.edit(rid, reset, actor));
        db.sql("update content_translations set due=null where id=?").param(second.id()).update();
        var retry = tx.execute(s -> job.claim());
        assertThat(retry.id()).isEqualTo(first.id());
        job.finish(retry,TranslationProvider.Result.ok("Done"));
        job.finish(retry,TranslationProvider.Result.ok("Duplicate"));
        db.sql("update restaurants set name='B'").update();
        job.discover();
        assertThat(api.read(rid,actor).fields()).anyMatch(f -> "Done".equals(f.value()) && !f.review());
        assertThat(tx.<TranslationJob.Work>execute(s -> job.claim())).isNull();
        db.sql("update restaurants set name='C'").update();
        assertThat(api.read(rid,actor).fields()).noneMatch(f -> "Done".equals(f.value()));

        Flyway.configure().dataSource(ds).placeholders(Map.of("sourceLanguage","en")).load().migrate();
        db.sql("insert into menu_categories(id,restaurant_id,name) values (gen_random_uuid(),?,'Drinks')").param(rid).update();
        assertThat(db.sql("select source_language from menu_categories").query(String.class).single()).isEqualTo("en");
        assertThat(db.sql("select source_language from restaurants").query(String.class).single()).isEqualTo("ru");
    }
}
