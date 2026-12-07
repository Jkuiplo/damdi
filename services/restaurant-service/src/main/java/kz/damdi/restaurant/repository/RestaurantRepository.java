package kz.damdi.restaurant.repository;

import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.domain.Restaurant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RestaurantRepository extends JpaRepository<Restaurant, UUID> {

    /**
     * Case-insensitive search. Both patterns are lower-case LIKE patterns built by
     * RestaurantService ("%" matches everything). We avoid the "(:p is null or ...)"
     * trick on purpose: PostgreSQL cannot infer the type of an untyped null parameter.
     */
    @Query("""
        select r from Restaurant r
        where (:includeInactive = true or r.active = true)
          and (lower(r.name) like :textPattern escape '!'
               or lower(r.cuisine) like :textPattern escape '!'
               or lower(coalesce(r.description, '')) like :textPattern escape '!')
          and lower(r.cuisine) like :cuisinePattern escape '!'
        order by r.name
        """)
    List<Restaurant> search(@Param("textPattern") String textPattern,
                            @Param("cuisinePattern") String cuisinePattern,
                            @Param("includeInactive") boolean includeInactive);
}
