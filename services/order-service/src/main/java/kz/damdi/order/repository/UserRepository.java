package kz.damdi.order.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, UUID> {

    @Query(value = "SELECT id FROM users WHERE id = :id FOR UPDATE", nativeQuery = true)
    UUID lockCheckout(@Param("id") UUID id);

    Optional<User> findByEmail(String normalizedEmail);

    boolean existsByEmail(String normalizedEmail);

    List<User> findAllByOrderByCreatedAtDesc();

    List<User> findByRestaurantIdAndRoleOrderByCreatedAtDesc(UUID restaurantId, String role);

    List<User> findByRoleOrderByCreatedAtDesc(String role);

    /**
     * One wrong password. Atomic (one UPDATE), so parallel guesses cannot slip past the limit:
     * reaching maxFailures locks the account until lockUntil and starts counting again.
     */
    @Modifying
    @Query(value = """
        UPDATE users SET
            locked_until  = CASE WHEN failed_logins + 1 >= :maxFailures THEN :lockUntil ELSE locked_until END,
            failed_logins = CASE WHEN failed_logins + 1 >= :maxFailures THEN 0 ELSE failed_logins + 1 END
        WHERE id = :id""", nativeQuery = true)
    void recordFailedLogin(@Param("id") UUID id, @Param("maxFailures") int maxFailures,
                           @Param("lockUntil") Instant lockUntil);

    @Query(value = "SELECT locked_until FROM users WHERE id = :id", nativeQuery = true)
    Instant findLockedUntil(@Param("id") UUID id);

    /** Successful login, password change or admin reset: forget earlier wrong passwords and any lock. */
    @Modifying
    @Query(value = "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = :id", nativeQuery = true)
    void clearFailedLogins(@Param("id") UUID id);

    /** What the token check needs, without loading the whole user. */
    interface TokenState {
        boolean isEnabled();
        int getTokenVersion();
    }

    @Query("SELECT u.enabled AS enabled, u.tokenVersion AS tokenVersion FROM User u WHERE u.id = :id")
    Optional<TokenState> findTokenState(@Param("id") UUID id);
}
