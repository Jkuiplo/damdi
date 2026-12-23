import { createBrowserRouter } from "react-router";
import { RequireAuth, RequireRole, SET_PASSWORD_PATH } from "./auth/RequireRole";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./features/auth/LoginPage";
import { RegisterPage } from "./features/auth/RegisterPage";
import { RestaurantsPage } from "./features/customer/RestaurantsPage";
import { MenuPage } from "./features/customer/MenuPage";
import { CartPage } from "./features/customer/CartPage";
import { OrdersPage } from "./features/customer/OrdersPage";
import { OrderTrackingPage } from "./features/customer/OrderTrackingPage";
import { CourierPage } from "./features/courier/CourierPage";
import { CourierStatsPage } from "./features/courier/CourierStatsPage";
import { KitchenPage } from "./features/restaurant/KitchenPage";
import { OwnerPage } from "./features/owner/OwnerPage";
import { OwnerRestaurantPage } from "./features/owner/OwnerRestaurantPage";
import { OwnerMenuPage } from "./features/owner/OwnerMenuPage";
import { StaffLayout } from "./features/restaurant/StaffLayout";
import { StopListPage } from "./features/restaurant/StopListPage";
import { TodayPage } from "./features/restaurant/TodayPage";
import { AdminDashboard } from "./features/admin/AdminDashboard";
import { AdminOrdersPage } from "./features/admin/AdminOrdersPage";
import { AdminSupportPage } from "./features/support/AdminSupportPage";
import { AdminRequestsPage } from "./features/admin/AdminRequestsPage";
import { AdminRestaurantsPage } from "./features/admin/AdminRestaurantsPage";
import { AdminRestaurantPage } from "./features/admin/AdminRestaurantPage";
import { AdminCouriersPage } from "./features/admin/AdminCouriersPage";
import { AdminUsersPage } from "./features/admin/AdminUsersPage";
import { AdminAuditPage } from "./features/admin/AdminAuditPage";
import { AccountPage } from "./features/account/AccountPage";
import { SetPasswordPage } from "./features/account/SetPasswordPage";

import { LandingPage } from "./features/public/LandingPage";
import { NotFoundPage, RouteErrorPage } from "./features/public/StatusPages";

// One SPA, role-based areas. Guards are for navigation only; the API enforces access.
//   public:     /  /login  /register
//   signed in:  everything inside AppShell; wrong role -> 403 page, unknown URL -> 404 page
//   temporary password (admin reset): only /set-password, without the app's navigation
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />, // a crash in any page shows an error page, not a blank screen
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: SET_PASSWORD_PATH, element: <SetPasswordPage /> },
          {
            element: <AppShell />,
            children: [
              { path: "/account", element: <AccountPage /> },   // every role
              {
                element: <RequireRole roles={["CUSTOMER"]} />,
                children: [
                  { path: "/restaurants", element: <RestaurantsPage /> },
                  { path: "/restaurants/:id", element: <MenuPage /> },
                  { path: "/cart", element: <CartPage /> },
                  { path: "/orders", element: <OrdersPage /> },
                  { path: "/orders/:id", element: <OrderTrackingPage /> },
                ],
              },
              { element: <RequireRole roles={["COURIER"]} />, children: [
                { path: "/courier", element: <CourierPage /> },
                { path: "/courier/stats", element: <CourierStatsPage /> },
              ] },
              {
                element: <RequireRole roles={["RESTAURANT_STAFF"]} />,
                children: [{
                  element: <StaffLayout />,      // new-order alert on every staff page
                  children: [
                    { path: "/kitchen", element: <KitchenPage /> },
                    { path: "/kitchen/today", element: <TodayPage /> },
                    { path: "/kitchen/stop-list", element: <StopListPage /> },
                  ],
                }],
              },
              {
                element: <RequireRole roles={["RESTAURANT_OWNER"]} />,
                children: [
                  { path: "/owner", element: <OwnerPage /> },
                  { path: "/owner/restaurant", element: <OwnerRestaurantPage /> },
                  { path: "/owner/menu", element: <OwnerMenuPage /> },
                ],
              },
              {
                element: <RequireRole roles={["ADMIN"]} />,
                children: [
                  { path: "/admin", element: <AdminDashboard /> },
                  { path: "/admin/orders", element: <AdminOrdersPage /> },
                  { path: "/admin/requests", element: <AdminRequestsPage /> },
                  { path: "/admin/support", element: <AdminSupportPage /> },
                  { path: "/admin/restaurants", element: <AdminRestaurantsPage /> },
                  { path: "/admin/restaurants/:id", element: <AdminRestaurantPage /> },
                  { path: "/admin/couriers", element: <AdminCouriersPage /> },
                  { path: "/admin/users", element: <AdminUsersPage /> },
                  { path: "/admin/audit", element: <AdminAuditPage /> },
                ],
              },
            ],
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
