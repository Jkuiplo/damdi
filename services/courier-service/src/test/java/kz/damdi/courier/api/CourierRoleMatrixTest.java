package kz.damdi.courier.api;

import static kz.damdi.courier.api.RoleMatrix.row;

import java.util.UUID;
import java.util.stream.Stream;
import kz.damdi.courier.config.JwtConfig;
import kz.damdi.courier.config.SecurityConfig;
import kz.damdi.courier.geocoding.GeocodingService;
import kz.damdi.courier.routing.RoutingService;
import kz.damdi.courier.service.CourierService;
import kz.damdi.courier.service.DeliveryService;
import kz.damdi.courier.service.DispatchService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Every courier-service endpoint against every kind of caller (letters: see {@link RoleMatrix}).
 * These are the endpoints the mobile courier app will use, so this table is also its contract.
 * Tracking and photos are open to any logged-in user at this level; DeliveryAccess then
 * answers 404 unless it is the order's customer, courier, restaurant or an admin.
 */
@WebMvcTest
@Import({SecurityConfig.class, JwtConfig.class})
@EnableConfigurationProperties(kz.damdi.courier.config.DamdiProperties.class)
@TestPropertySource(properties = {
    "damdi.jwt.secret=test-secret-test-secret-test-secret-1234",
    "damdi.jwt.issuer=damdi"})
class CourierRoleMatrixTest {

    private static final String ORDER = UUID.randomUUID().toString();
    private static final String D = "/api/deliveries/" + ORDER;

    @Autowired
    MockMvc mvc;
    @MockitoBean
    CourierService courierService;
    @MockitoBean
    DeliveryService deliveryService;
    @MockitoBean
    DispatchService dispatchService;
    @MockitoBean
    RoutingService routingService;
    @MockitoBean
    GeocodingService geocodingService;

    static Stream<RoleMatrix.Row> endpoints() {
        return Stream.of(
            //                                                                         anon cust staff own cour admin svc temp
            row("GET", "/api/couriers/me",                                              "U    F    F     F   A    F     F  F"),
            row("PATCH", "/api/couriers/me/availability", "{\"available\":true}",      "U    F    F     F   A    F     F  F"),
            row("PUT", "/api/couriers/me/location", "{\"lat\":51.1,\"lng\":71.4}",     "U    F    F     F   A    F     F  F"),
            row("GET", "/api/couriers",                                                 "U    F    F     F   F    A     F  F"),
            row("PATCH", "/api/couriers/" + RoleMatrix.COURIER + "/active",
                "{\"active\":false}",                                                   "U    F    F     F   F    A     F  F"),

            row("POST", D + "/claim",                                                   "U    F    F     F   A    F     F  F"),
            row("POST", D + "/give-back", "{\"reason\":\"flat tyre\"}",              "U    F    F     F   A    F     F  F"),
            row("GET", "/api/deliveries/offers",                                        "U    F    F     F   A    F     F  F"),
            row("POST", "/api/deliveries/offers/" + ORDER + "/accept",                  "U    F    F     F   A    F     F  F"),
            row("POST", "/api/deliveries/offers/" + ORDER + "/decline",                 "U    F    F     F   A    F     F  F"),
            row("GET", "/api/admin/deliveries/alerts",                                  "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/deliveries/" + ORDER,                                "U    F    F     F   F    A     F  F"),
            row("POST", "/api/admin/deliveries/" + ORDER + "/assign",
                "{\"courierId\":\"" + RoleMatrix.COURIER + "\"}",                         "U    F    F     F   F    A     F  F"),
            row("POST", D + "/photos/upload-url", "{\"contentType\":\"image/jpeg\"}",  "U    F    F     F   A    F     F  F"),
            row("GET", D + "/tracking",                                                 "U    A    A     A   A    A     F  F"),
            row("GET", D + "/photos",                                                   "U    A    A     A   A    A     F  F"),

            row("GET", "/api/routes?fromLat=51.1&fromLng=71.4&toLat=51.2&toLng=71.5",  "U    A    A     A   A    A     F  F"),
            row("GET", "/api/geocode/reverse?lat=51.1&lng=71.4",                        "U    A    A     A   A    A     F  F"),

            row("POST", "/internal/couriers",
                "{\"userId\":\"" + UUID.randomUUID() + "\",\"name\":\"N\"}",            "U    F    F     F   F    F     A  F"),
            row("PATCH", "/internal/couriers/by-user/" + UUID.randomUUID(), "{\"active\":false}",
                                                                                        "U    F    F     F   F    F     A  F"),
            row("PUT", "/internal/dispatches/" + ORDER, "{\"orderId\":\"" + ORDER + "\",\"status\":\"READY\","
                + "\"restaurantId\":\"" + ORDER + "\",\"customerId\":\"" + ORDER + "\",\"restaurantName\":\"R\","
                + "\"restaurantAddress\":\"A\",\"dropoffAddress\":\"B\"}",                     "U    F    F     F   F    F     A  F"),
            row("POST", "/internal/photos/result",
                "{\"objectKey\":\"deliveries/x.jpg\",\"verified\":true}",               "U    F    F     F   F    F     A  F"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("endpoints")
    void onlyTheRightCallersGetThrough(RoleMatrix.Row row) throws Exception {
        RoleMatrix.check(mvc, row);
    }
}
