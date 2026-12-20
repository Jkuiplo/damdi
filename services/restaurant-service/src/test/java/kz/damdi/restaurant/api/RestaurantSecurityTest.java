package kz.damdi.restaurant.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.config.SecurityConfig;
import kz.damdi.restaurant.config.TokenVersions;
import kz.damdi.restaurant.service.ImageUrls;
import kz.damdi.restaurant.service.MenuService;
import kz.damdi.restaurant.service.OpenStatus;
import kz.damdi.restaurant.service.RestaurantService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Checks that the backend, not just the UI, enforces who may call what. */
@WebMvcTest(controllers = {RestaurantController.class, MenuController.class, InternalController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
    "damdi.jwt.secret=test-secret-test-secret-test-secret-1234",
    "damdi.jwt.issuer=damdi"})
class RestaurantSecurityTest {
    @MockitoBean kz.damdi.restaurant.translation.CatalogueLanguage catalogueLanguage;

    private static final UUID RESTAURANT = UUID.randomUUID();
    private static final String VALID_BODY = """
        {"name":"X","cuisine":"Y","address":"Z","lat":43.2,"lng":76.9}""";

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

    private static RequestPostProcessor as(String role, UUID restaurantId) {
        return jwt()
            .jwt(j -> {
                j.subject(UUID.randomUUID().toString()).claim("role", role);
                if (restaurantId != null) {
                    j.claim("restaurantId", restaurantId.toString());
                }
            })
            .authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }

    @Test
    void anonymousCanBrowseRestaurants() throws Exception {
        when(restaurantService.search(any(), any(), anyBoolean())).thenReturn(List.of());
        mvc.perform(get("/api/restaurants"))
            .andExpect(status().isOk())
            .andExpect(header().exists("X-Request-Id"));
    }

    @Test
    void anonymousCannotCreateRestaurant() throws Exception {
        mvc.perform(post("/api/restaurants").contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void ownerCannotCreateRestaurant() throws Exception {
        mvc.perform(post("/api/restaurants").with(as("RESTAURANT_OWNER", RESTAURANT))
                .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
            .andExpect(status().isForbidden());
    }

    @Test
    void customerCannotUpdateRestaurant() throws Exception {
        mvc.perform(put("/api/restaurants/" + RESTAURANT).with(as("CUSTOMER", null))
                .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
            .andExpect(status().isForbidden());
    }

    @Test
    void ownerOfAnotherRestaurantIsRejectedByService() throws Exception {
        // The role passes @PreAuthorize; the service then applies the ownership rule.
        when(restaurantService.update(eq(RESTAURANT), any(), any(CurrentUser.class)))
            .thenThrow(ApiException.forbidden("You can only edit your own restaurant"));
        mvc.perform(put("/api/restaurants/" + RESTAURANT).with(as("RESTAURANT_OWNER", UUID.randomUUID()))
                .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
            .andExpect(status().isForbidden());
    }

    @Test
    void internalEndpointsRequireServiceRole() throws Exception {
        String body = "{\"restaurantId\":\"" + RESTAURANT + "\",\"itemIds\":[\"" + UUID.randomUUID() + "\"]}";
        mvc.perform(post("/internal/menu-items/lookup").with(as("ADMIN", null))
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isForbidden());
    }

    @Test
    void invalidBodyIsBadRequest() throws Exception {
        mvc.perform(post("/api/restaurants").with(as("ADMIN", null))
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"\"}"))
            .andExpect(status().isBadRequest());
    }
}
