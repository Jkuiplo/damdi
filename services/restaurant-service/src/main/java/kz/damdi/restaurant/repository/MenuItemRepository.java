package kz.damdi.restaurant.repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.domain.MenuItem;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MenuItemRepository extends JpaRepository<MenuItem, UUID> {

    List<MenuItem> findByRestaurantIdOrderByNameAsc(UUID restaurantId);

    List<MenuItem> findByRestaurantIdAndIdIn(UUID restaurantId, Collection<UUID> ids);

    boolean existsByCategoryId(UUID categoryId);
}
