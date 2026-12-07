import { createBrowserRouter, Navigate } from "react-router";
import { homeFor, useAuth } from "./auth/AuthContext";
import { RequireRole } from "./auth/RequireRole";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./features/auth/LoginPage";
import { RegisterPage } from "./features/auth/RegisterPage";
import { RestaurantsPage } from "./features/customer/RestaurantsPage";
import { MenuPage } from "./features/customer/MenuPage";
import { CartPage } from "./features/customer/CartPage";
import { OrdersPage } from "./features/customer/OrdersPage";
import { OrderTrackingPage } from "./features/customer/OrderTrackingPage";
import { CourierPage } from "./features/courier/CourierPage";
import { KitchenPage } from "./features/restaurant/KitchenPage";
import { OwnerPage } from "./features/owner/OwnerPage";
import { AdminDashboard } from "./features/admin/AdminDashboard";
import { AdminOrdersPage } from "./features/admin/AdminOrdersPage";
import { AdminRestaurantsPage } from "./features/admin/AdminRestaurantsPage";
import { AdminCouriersPage } from "./features/admin/AdminCouriersPage";
import { AdminUsersPage } from "./features/admin/AdminUsersPage";

function Home() {
  const { user } = useAuth();
  return <Navigate to={user ? homeFor(user.role) : "/login"} replace />;
}

// One SPA, role-based areas. Guards are for navigation only; the API enforces access.
export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  { path: "/register", element: <RegisterPage /> },
  {
    element: <AppShell />,
    children: [
      { path: "/", element: <Home /> },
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
      { element: <RequireRole roles={["COURIER"]} />, children: [{ path: "/courier", element: <CourierPage /> }] },
      { element: <RequireRole roles={["RESTAURANT_STAFF"]} />, children: [{ path: "/kitchen", element: <KitchenPage /> }] },
      { element: <RequireRole roles={["RESTAURANT_OWNER"]} />, children: [{ path: "/owner", element: <OwnerPage /> }] },
      {
        element: <RequireRole roles={["ADMIN"]} />,
        children: [
          { path: "/admin", element: <AdminDashboard /> },
          { path: "/admin/orders", element: <AdminOrdersPage /> },
          { path: "/admin/restaurants", element: <AdminRestaurantsPage /> },
          { path: "/admin/couriers", element: <AdminCouriersPage /> },
          { path: "/admin/users", element: <AdminUsersPage /> },
        ],
      },
      { path: "*", element: <Home /> },
    ],
  },
]);
