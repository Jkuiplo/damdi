package kz.damdi.restaurant.repository;

import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.domain.MenuCategory;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MenuCategoryRepository extends JpaRepository<MenuCategory, UUID> {

    List<MenuCategory> findByRestaurantIdOrderByPositionAscNameAsc(UUID restaurantId);
}
