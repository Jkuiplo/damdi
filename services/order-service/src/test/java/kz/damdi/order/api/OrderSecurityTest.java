package kz.damdi.order.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import kz.damdi.order.api.dto.AuthResponse;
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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Role checks are enforced by the backend for every endpoint group. */
@WebMvcTest
@Import({SecurityConfig.class, JwtConfig.class})
@EnableConfigurationProperties(kz.damdi.order.config.DamdiProperties.class)
@TestPropertySource(properties = {
    "damdi.jwt.secret=test-secret-test-secret-test-secret-1234",
    "damdi.jwt.issuer=damdi"})
class OrderSecurityTest {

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

    private static RequestPostProcessor as(String role) {
        return jwt().jwt(j -> j.subject(UUID.randomUUID().toString()).claim("role", role))
            .authorities(new SimpleGrantedAuthority("ROLE_" + role));
    }

    @Test
    void courierAnalyticsUsesOnlyTheAuthenticatedCourier() throws Exception {
        mvc.perform(get("/api/analytics/courier").param("courierId", UUID.randomUUID().toString())
                .with(RoleMatrix.as("COURIER")))
            .andExpect(status().isOk());
        verify(analyticsService).courier(RoleMatrix.COURIER, 7);
    }

    @Test
    void loginIsPublic() throws Exception {
        when(authService.login(any())).thenReturn(new AuthResponse("t", null, null));
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"a@b.kz\",\"password\":\"x\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void ordersNeedLogin() throws Exception {
        mvc.perform(get("/api/orders/my")).andExpect(status().isUnauthorized());
    }

    @Test
    void courierCannotPlaceOrders() throws Exception {
        mvc.perform(post("/api/orders").with(as("COURIER")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"restaurantId\":\"" + UUID.randomUUID() + "\",\"items\":[{\"menuItemId\":\""
                    + UUID.randomUUID() + "\",\"quantity\":1}],\"dropoffAddress\":\"x\",\"dropoffLat\":1,\"dropoffLng\":1}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void nonAdminsCannotUseAdminApi() throws Exception {
        for (String role : new String[] {"CUSTOMER", "RESTAURANT_STAFF", "RESTAURANT_OWNER", "COURIER"}) {
            mvc.perform(get("/api/admin/orders").with(as(role))).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/admin/orders").with(as("ADMIN"))).andExpect(status().isOk());
    }

    @Test
    void ownerCannotChangeOrderStatus() throws Exception {
        mvc.perform(post("/api/orders/" + UUID.randomUUID() + "/transitions").with(as("RESTAURANT_OWNER"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"to\":\"ACCEPTED\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void staffCannotSeeAnalytics() throws Exception {
        mvc.perform(get("/api/analytics/restaurants/" + UUID.randomUUID()).with(as("RESTAURANT_STAFF")))
            .andExpect(status().isForbidden());
    }

    @Test
    void internalApiNeedsServiceRole() throws Exception {
        mvc.perform(post("/internal/orders/" + UUID.randomUUID() + "/status").with(as("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"to\":\"DELIVERED\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void ownerSeesOnlyOwnRestaurantAnalytics() throws Exception {
        // RoleMatrix tokens carry restaurantId = RoleMatrix.RESTAURANT
        mvc.perform(get("/api/analytics/restaurants/" + RoleMatrix.RESTAURANT).with(RoleMatrix.as("RESTAURANT_OWNER")))
            .andExpect(status().isOk());
        mvc.perform(get("/api/analytics/restaurants/" + UUID.randomUUID()).with(RoleMatrix.as("RESTAURANT_OWNER")))
            .andExpect(status().isForbidden());
    }
}
