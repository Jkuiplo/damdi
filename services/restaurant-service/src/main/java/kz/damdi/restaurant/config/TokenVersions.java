package kz.damdi.restaurant.config;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * restaurant-service's copy of users.token_version (order-service owns users). Only versions
 * that went up are stored; see V2 migration and TokenVersionValidator.
 */
@Repository
public class TokenVersions {

    private final JdbcClient jdbc;
    private final Clock clock;

    public TokenVersions(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public Optional<Integer> find(UUID userId) {
        return jdbc.sql("SELECT version FROM user_token_versions WHERE user_id = ?")
            .param(userId).query(Integer.class).optional();
    }

    /**
     * Stores the new version. GREATEST: a version never goes down, so a repeated or late call
     * (retries, two changes close together) cannot bring revoked tokens back.
     */
    public void raise(UUID userId, int version) {
        jdbc.sql("""
                INSERT INTO user_token_versions (user_id, version, updated_at) VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE
                SET version = GREATEST(user_token_versions.version, EXCLUDED.version),
                    updated_at = EXCLUDED.updated_at
                """)
            .params(userId, version, Timestamp.from(clock.instant()))
            .update();
    }
}
