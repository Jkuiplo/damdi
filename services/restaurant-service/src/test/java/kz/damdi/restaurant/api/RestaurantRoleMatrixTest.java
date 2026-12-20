package kz.damdi.restaurant.api;

import static kz.damdi.restaurant.api.RoleMatrix.row;

import java.util.UUID;
import java.util.stream.Stream;
import kz.damdi.restaurant.audit.AuditController;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.SecurityConfig;
import kz.damdi.restaurant.config.TokenVersions;
import kz.damdi.restaurant.service.ImageService;
import kz.damdi.restaurant.service.ImageUrls;
import kz.damdi.restaurant.service.MenuService;
import kz.damdi.restaurant.service.OpenStatus;
import kz.damdi.restaurant.service.RestaurantService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Every restaurant-service endpoint against every kind of caller (letters: see {@link RoleMatrix}).
 * "A" for owner/staff only means "past the role check": whether it is THEIR restaurant is
 * decided by RestaurantAccess (RestaurantAccessTest).
 */
@WebMvcTest(controllers = {kz.damdi.restaurant.translation.TranslationController.class, RestaurantController.class, MenuController.class, InternalController.class,
    AuditController.class, ImageController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
    "damdi.jwt.secret=test-secret-test-secret-test-secret-1234",
    "damdi.jwt.issuer=damdi"})
class RestaurantRoleMatrixTest {
    @MockitoBean kz.damdi.restaurant.translation.TranslationService translations;
    @MockitoBean kz.damdi.restaurant.translation.CatalogueLanguage catalogueLanguage;

    private static final String R = "/api/restaurants/" + RoleMatrix.RESTAURANT;
    private static final String ID = UUID.randomUUID().toString();
    private static final String RESTAURANT = "{\"name\":\"X\",\"cuisine\":\"Y\",\"address\":\"Z\",\"lat\":51.1,\"lng\":71.4}";
    private static final String HOURS = "{\"days\":[{\"day\":1,\"opens\":\"10:00\",\"closes\":\"22:00\"}]}";
    private static final String CATEGORY = "{\"name\":\"Soups\",\"position\":1}";
    private static final String UPLOAD = "{\"target\":\"MENU_ITEM\",\"targetId\":\"" + ID
        + "\",\"contentType\":\"image/jpeg\",\"sizeBytes\":1000}";
    private static final String IMAGE = "{\"key\":\"incoming/x\"}";
    private static final String ITEM = "{\"categoryId\":\"" + ID + "\",\"name\":\"Soup\",\"priceMinor\":100}";

    @Autowired
    MockMvc mvc;
    @MockitoBean
    RestaurantService restaurantService;
    @MockitoBean
    MenuService menuService;
    @MockitoBean
    OpenStatus openStatus;
    @MockitoBean
    TokenVersions tokenVersions;
    @MockitoBean
    ImageUrls imageUrls;
    @MockitoBean
    ImageService imageService;
    @MockitoBean
    AuditService auditService;

    static Stream<RoleMatrix.Row> endpoints() {
        return Stream.of(
            //                                                                    anon cust staff own cour admin svc temp
            row("GET", "/api/restaurants",                                         "A    A    A     A   A    A     A  A"),
            row("GET", R,                                                          "A    A    A     A   A    A     A  A"),
            row("GET", R + "/menu",                                                "A    A    A     A   A    A     A  A"),

            row("POST", "/api/restaurants", RESTAURANT,                            "U    F    F     F   F    A     F  F"),
            row("PUT", R, RESTAURANT,                                              "U    F    F     A   F    A     F  F"),
            row("PATCH", R + "/active", "{\"active\":false}",                      "U    F    F     F   F    A     F  F"),
            row("PATCH", R + "/accepting-orders", "{\"acceptingOrders\":false}",   "U    F    F     A   F    A     F  F"),
            row("PUT", R + "/opening-hours", HOURS,                                "U    F    F     A   F    A     F  F"),

            row("GET", R + "/translations", "U F F A F A F F"),
            row("PUT", R + "/translations", "{\"entityType\":\"MENU_ITEM\",\"entityId\":\"" + ID
                + "\",\"field\":\"name\",\"lang\":\"kk\",\"value\":\"Soup\"}", "U F F A F A F F"),
            row("POST", R + "/categories", CATEGORY,                               "U    F    F     A   F    A     F  F"),
            row("PUT", R + "/categories/" + ID, CATEGORY,                          "U    F    F     A   F    A     F  F"),
            row("DELETE", R + "/categories/" + ID,                                 "U    F    F     A   F    A     F  F"),
            row("POST", R + "/items", ITEM,                                        "U    F    F     A   F    A     F  F"),
            row("PUT", R + "/items/" + ID, ITEM,                                   "U    F    F     A   F    A     F  F"),
            row("DELETE", R + "/items/" + ID,                                      "U    F    F     A   F    A     F  F"),
            // pictures: owner and admin; staff only run the stop list
            row("POST", R + "/images/upload-url", UPLOAD,                          "U    F    F     A   F    A     F  F"),
            row("PUT", R + "/image", IMAGE,                                        "U    F    F     A   F    A     F  F"),
            row("DELETE", R + "/image",                                            "U    F    F     A   F    A     F  F"),
            row("PUT", R + "/items/" + ID + "/image", IMAGE,                       "U    F    F     A   F    A     F  F"),
            row("DELETE", R + "/items/" + ID + "/image",                           "U    F    F     A   F    A     F  F"),
            // staff may mark an item sold out (stop-list), nothing else on the menu
            row("PATCH", R + "/items/" + ID + "/availability", "{\"available\":false}", "U F    A     A   F    A     F  F"),

            row("POST", "/internal/menu-items/lookup",
                "{\"restaurantId\":\"" + RoleMatrix.RESTAURANT + "\",\"itemIds\":[\"" + ID + "\"]}",
                                                                                   "U    F    F     F   F    F     A  F"),
            row("PUT", "/internal/users/" + ID + "/token-version", "{\"version\":2}", "U    F    F     F   F    F     A  F"),
            row("PUT", "/internal/menu-items/" + ID + "/rating", "{\"count\":3,\"average\":4.5}",
                                                                                   "U    F    F     F   F    F     A  F"),

            row("GET", "/api/admin/restaurant-audit",                              "U    F    F     F   F    A     F  F"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("endpoints")
    void onlyTheRightCallersGetThrough(RoleMatrix.Row row) throws Exception {
        RoleMatrix.check(mvc, row);
    }
}
