package kz.damdi.courier.service;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.CourierDto;
import kz.damdi.courier.api.dto.CreateCourierRequest;
import kz.damdi.courier.api.dto.LocationDto;
import kz.damdi.courier.api.dto.LocationUpdate;
import kz.damdi.courier.api.dto.SyncCourierRequest;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Courier;
import kz.damdi.courier.domain.CourierLocation;
import kz.damdi.courier.repository.CourierLocationRepository;
import kz.damdi.courier.repository.CourierRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CourierService {

    private static final Logger log = LoggerFactory.getLogger(CourierService.class);

    private final CourierRepository couriers;
    private final CourierLocationRepository locations;
    private final Clock clock;

    public CourierService(CourierRepository couriers, CourierLocationRepository locations, Clock clock) {
        this.couriers = couriers;
        this.locations = locations;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public CourierDto me(CurrentUser user) {
        Courier c = ownProfile(user);
        return CourierDto.from(c, LocationDto.from(locations.findById(c.getId()).orElse(null)));
    }

    @Transactional
    public CourierDto setAvailability(CurrentUser user, boolean available) {
        Courier c = ownProfile(user);
        if (available && !c.isActive()) {
            throw ApiException.forbidden("Your courier account is deactivated");
        }
        c.setAvailable(available);
        c.markSeen(clock.instant());
        return CourierDto.from(c, LocationDto.from(locations.findById(c.getId()).orElse(null)));
    }

    @Transactional
    public CourierDto setVehicle(CurrentUser user, String vehicle) {
        Courier c = ownProfile(user);
        if (!c.isActive() || !c.getUserId().equals(user.userId())) {
            throw ApiException.forbidden("An active courier profile is required");
        }
        c.setVehicle(vehicle);
        return CourierDto.from(c, LocationDto.from(locations.findById(c.getId()).orElse(null)));
    }

    /** Called every few seconds by the courier app: one upsert, nothing else. */
    @Transactional
    public void updateLocation(CurrentUser user, LocationUpdate update) {
        if (user.courierId() == null) {
            throw ApiException.forbidden("No courier profile linked to this account");
        }
        locations.upsert(user.courierId(), update.lat(), update.lng(), update.heading(), clock.instant());
    }

    // ---- admin ----

    @Transactional(readOnly = true)
    public List<CourierDto> list() {
        Map<UUID, CourierLocation> byCourier = locations.findAll().stream()
            .collect(Collectors.toMap(CourierLocation::getCourierId, Function.identity()));
        return couriers.findAllByOrderByNameAsc().stream()
            .map(c -> CourierDto.from(c, LocationDto.from(byCourier.get(c.getId()))))
            .toList();
    }

    /** Called by order-service when a courier's login changes (profile edit, block/unblock). */
    @Transactional
    public CourierDto syncFromUser(UUID userId, SyncCourierRequest req) {
        Courier c = couriers.findByUserId(userId).orElseThrow(() -> ApiException.notFound("Courier"));
        if (req.name() != null) {
            c.setName(req.name());
        }
        if (req.phone() != null) {
            c.setPhone(req.phone().isBlank() ? null : req.phone());   // "" = removed
        }
        if (req.active() != null) {
            c.setActive(req.active());
            if (!req.active()) {
                c.setAvailable(false);   // a blocked courier goes offline at once
            }
        }
        log.info("Courier profile synced from user courierId={} active={}", c.getId(), req.active());
        return CourierDto.from(c, LocationDto.from(locations.findById(c.getId()).orElse(null)));
    }

    @Transactional
    public CourierDto setActive(UUID courierId, boolean active) {
        Courier c = couriers.findById(courierId).orElseThrow(() -> ApiException.notFound("Courier"));
        c.setActive(active);
        if (!active) {
            c.setAvailable(false);
        }
        log.info("Courier active flag changed courierId={} active={}", courierId, active);
        return CourierDto.from(c, LocationDto.from(locations.findById(c.getId()).orElse(null)));
    }

    // ---- internal ----

    /** Called by order-service when an admin creates a courier login. Idempotent on userId. */
    @Transactional
    public CourierDto createProfile(CreateCourierRequest req) {
        Courier c = couriers.findByUserId(req.userId()).orElseGet(() -> {
            Courier created = couriers.save(new Courier(req.userId(), req.name(), req.phone(), req.vehicle(),
                clock.instant()));
            log.info("Courier profile created courierId={}", created.getId());
            return created;
        });
        return CourierDto.from(c, null);
    }

    Courier ownProfile(CurrentUser user) {
        if (user.courierId() == null) {
            throw ApiException.forbidden("No courier profile linked to this account");
        }
        return couriers.findById(user.courierId()).orElseThrow(() -> ApiException.notFound("Courier"));
    }
}
