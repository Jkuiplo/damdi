package kz.damdi.order.api;

import static kz.damdi.order.api.RoleMatrix.row;

import java.util.UUID;
import java.util.stream.Stream;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.config.JwtConfig;
import kz.damdi.order.config.SecurityConfig;
import kz.damdi.order.partner.PartnerRequestService;
import kz.damdi.order.service.AnalyticsService;
import kz.damdi.order.service.AuthService;
import kz.damdi.order.service.KitchenStatsService;
import kz.damdi.order.service.OrderService;
import kz.damdi.order.service.RatingService;
import kz.damdi.order.service.UserAdminService;
import kz.damdi.order.support.SupportService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** Every order-service endpoint against every kind of caller. See {@link RoleMatrix} for the letters. */
@WebMvcTest
@Import({SecurityConfig.class, JwtConfig.class})
@EnableConfigurationProperties(kz.damdi.order.config.DamdiProperties.class)
@TestPropertySource(properties = {
    "damdi.jwt.secret=test-secret-test-secret-test-secret-1234",
    "damdi.jwt.issuer=damdi"})
class OrderRoleMatrixTest {

    private static final String ID = UUID.randomUUID().toString();
    private static final String R = RoleMatrix.RESTAURANT.toString();
    private static final String RATE = "{\"ratings\":[{\"menuItemId\":\"" + ID + "\",\"stars\":5}]}";
    private static final String NEW_ORDER = "{\"restaurantId\":\"" + R + "\",\"items\":[{\"menuItemId\":\"" + ID
        + "\",\"quantity\":1}],\"dropoffAddress\":\"x\",\"dropoffLat\":51.1,\"dropoffLng\":71.4}";
    private static final String QUOTE = "{\"restaurantId\":\"" + R + "\",\"items\":[{\"menuItemId\":\"" + ID
        + "\",\"quantity\":1}],\"dropoffLat\":51.1,\"dropoffLng\":71.4}";
    private static final String NEW_USER = "{\"email\":\"n@damdi.kz\",\"password\":\"password1\","
        + "\"fullName\":\"N\",\"role\":\"CUSTOMER\"}";

    @Autowired
    MockMvc mvc;
    @MockitoBean
    OrderService orderService;
    @MockitoBean
    RatingService ratingService;
    @MockitoBean
    AuthService authService;
    @MockitoBean
    UserAdminService userAdminService;
    @MockitoBean
    AnalyticsService analyticsService;
    @MockitoBean
    KitchenStatsService kitchenStatsService;
    @MockitoBean
    PartnerRequestService partnerRequestService;
    @MockitoBean
    SupportService supportService;
    @MockitoBean
    AuditService auditService;

    static Stream<RoleMatrix.Row> endpoints() {
        return Stream.of(
            //                                                                            anon cust staff own cour admin svc temp
            row("POST", "/api/auth/login", "{\"email\":\"a@b.kz\",\"password\":\"x\"}", "A    A    A     A   A    A     A  A"),
            row("POST", "/api/auth/register",
                "{\"email\":\"a@b.kz\",\"password\":\"password1\",\"fullName\":\"A\"}", "A    A    A     A   A    A     A  A"),
            row("GET", "/api/auth/staff",                                                 "U    F    F     A   F    F     F  F"),
            row("POST", "/api/auth/staff", "{\"email\":\"n@damdi.kz\",\"fullName\":\"New\"}", "U    F    F     A   F    F     F  F"),
            // a temporary-password token may read itself and set a new password, nothing else
            row("GET", "/api/auth/me",                                                    "U    A    A     A   A    A     F  A"),
            row("PATCH", "/api/auth/me", "{\"phone\":\"+77010000000\"}",              "U    A    A     A   A    A     F  F"),
            row("POST", "/api/auth/password", "{\"newPassword\":\"new-password-1\"}", "U    A    A     A   A    A     F  A"),

            row("POST", "/api/orders", NEW_ORDER,                                         "U    A    F     F   F    F     F  F"),
            row("POST", "/api/orders/quote", QUOTE,                                       "U    A    F     F   F    F     F  F"),
            row("GET", "/api/orders/my",                                                  "U    A    F     F   F    F     F  F"),
            // dish ratings: customers only, and RatingService answers 404 unless it is their order
            row("GET", "/api/orders/my/to-rate",                                          "U    A    F     F   F    F     F  F"),
            row("GET", "/api/orders/" + ID + "/ratings",                                  "U    A    F     F   F    F     F  F"),
            row("POST", "/api/orders/" + ID + "/ratings", RATE,                           "U    A    F     F   F    F     F  F"),
            // any logged-in user may ask; OrderAccess then answers 404 unless it is "their" order
            row("GET", "/api/orders/" + ID,                                               "U    A    A     A   A    A     F  F"),
            // who may make WHICH step is decided by OrderTransitions (see OrderTransitionsTest)
            row("POST", "/api/orders/" + ID + "/transitions", "{\"to\":\"ACCEPTED\"}",   "U    A    A     F   A    A     F  F"),
            row("GET", "/api/orders/restaurant/" + R + "?active=true",                    "U    F    A     A   F    A     F  F"),
            row("GET", "/api/orders/restaurant/" + R + "/today",                          "U    F    A     A   F    A     F  F"),
            row("GET", "/api/orders/available",                                           "U    F    F     F   A    F     F  F"),
            row("GET", "/api/orders/courier?active=true",                                 "U    F    F     F   A    F     F  F"),

            row("GET", "/api/analytics/restaurants/" + R,                                 "U    F    F     A   F    A     F  F"),
            row("GET", "/api/analytics/courier",                                          "U    F    F     F   A    F     F  F"),
            row("GET", "/api/analytics/platform",                                         "U    F    F     F   F    A     F  F"),

            row("GET", "/api/admin/orders",                                               "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/orders/active-counts",                                 "U    F    F     F   F    A     F  F"),
            row("POST", "/api/admin/orders/" + ID + "/force-status",
                "{\"status\":\"CANCELLED\",\"reason\":\"test\"}",                         "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/users",                                                "U    F    F     F   F    A     F  F"),
            row("POST", "/api/admin/users", NEW_USER,                                     "U    F    F     F   F    A     F  F"),
            row("PATCH", "/api/admin/users/" + ID, "{\"enabled\":false}",                 "U    F    F     F   F    A     F  F"),
            row("POST", "/api/admin/users/" + ID + "/reset-password",                     "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/audit?action=USER_BLOCKED",                            "U    F    F     F   F    A     F  F"),
            row("POST", "/api/partner-requests",
                "{\"name\":\"Ai\",\"restaurantName\":\"Baursak\",\"contact\":\"+77015550101\"}", "A    A    A     A   A    A     A  A"),
            row("GET", "/api/admin/partner-requests?status=NEW",                         "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/partner-requests/" + RoleMatrix.RESTAURANT,                     "U    F    F     F   F    A     F  F"),
            row("PATCH", "/api/admin/partner-requests/" + RoleMatrix.RESTAURANT, "{\"status\":\"CONTACTED\"}",
                                                                                          "U    F    F     F   F    A     F  F"),
            // support chat: customers and couriers talk, admins answer
            row("GET", "/api/support/conversation",                                       "U    A    F     F   A    F     F  F"),
            row("POST", "/api/support/messages", "{\"text\":\"where is my order?\"}",  "U    A    F     F   A    F     F  F"),
            row("GET", "/api/admin/support?status=NEEDS_HUMAN",                           "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/support/waiting",                                      "U    F    F     F   F    A     F  F"),
            row("GET", "/api/admin/support/" + ID,                                        "U    F    F     F   F    A     F  F"),
            row("POST", "/api/admin/support/" + ID + "/messages", "{\"text\":\"Hello\"}",  "U    F    F     F   F    A     F  F"),
            row("POST", "/api/admin/support/" + ID + "/hand-back",                        "U    F    F     F   F    A     F  F"),

            row("POST", "/internal/orders/" + ID + "/assign-courier",
                "{\"courierId\":\"" + RoleMatrix.COURIER + "\"}",                         "U    F    F     F   F    F     A  F"),
            row("POST", "/internal/orders/" + ID + "/unassign-courier", "{\"courierId\":\"" + ID + "\"}",
                                                                                          "U    F    F     F   F    F     A  F"),
            row("POST", "/internal/orders/" + ID + "/reassign-courier",
                "{\"courierId\":\"" + ID + "\",\"adminUserId\":\"" + ID + "\"}",             "U    F    F     F   F    F     A  F"),
            row("POST", "/internal/orders/" + ID + "/status", "{\"to\":\"DELIVERED\"}",  "U    F    F     F   F    F     A  F"),
            row("GET", "/internal/orders/" + ID,                                          "U    F    F     F   F    F     A  F"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("endpoints")
    void onlyTheRightCallersGetThrough(RoleMatrix.Row row) throws Exception {
        RoleMatrix.check(mvc, row);
    }
}
