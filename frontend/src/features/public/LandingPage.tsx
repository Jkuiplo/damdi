import { Language } from "../../components/Language";
import { cityName, tr } from "../../i18n";
import { useCallback, useState } from "react";
import { Link, Navigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { listRestaurants } from "../../api/endpoints";
import { homeFor, useAuth } from "../../auth/AuthContext";
import { CONTAINER, Logo } from "../../components/AppShell";
import { RESTAURANT_GRID, RestaurantCard } from "../../components/RestaurantCard";
import { Spinner } from "../../components/ui";
import { APP_NAME } from "../../config";
import { PartnerForm } from "./PartnerForm";

/** Public start page. Signed-in users go straight to their own area. */
export function LandingPage() {
  const { user } = useAuth();
  const restaurants = useQuery({ queryKey: ["restaurants", ""], queryFn: () => listRestaurants(), enabled: !user });
  const [partnerForm, setPartnerForm] = useState(false);
  const closePartnerForm = useCallback(() => setPartnerForm(false), []);   // stable: the sheet's effect depends on it
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  const city = cityName();

  return (
    <div className="min-h-full">
      <PublicHeader />
      <section className={`${CONTAINER} pb-10 pt-8 md:pb-14 md:pt-16`}>
        <h1 className="max-w-3xl text-[32px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[52px]">
          {tr("Food from {{city}}'s best kitchens,", { city })} {tr("at your door")}.
        </h1>
        <p className="mt-4 max-w-xl text-[17px] text-muted">
          {tr("Order in a minute, watch your courier on the map, and get a photo when it's delivered.")}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link to="/register" className="btn btn-primary btn-lg">{tr("Order now")}</Link>
          <Link to="/login" className="btn btn-secondary btn-lg">{tr("I have an account")}</Link>
        </div>
        <ul className="mt-10 grid gap-x-10 sm:grid-cols-3 md:mt-14">
          {[
            { title: tr("Cooked fresh"), text: tr("The kitchen starts when you order.") },
            { title: tr("Live tracking"), text: tr("See the courier move on the real route, with ETA.") },
            { title: tr("Photo proof"), text: tr("Every delivery is confirmed with a checked photo.") },
          ].map((f) => (
            <li key={f.title} className="min-w-0 border-t border-line-soft py-4 [overflow-wrap:anywhere]">
              <p className="h3">{f.title}</p>
              <p className="text-[15px] text-muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${CONTAINER} pb-16`}>
        <h2 className="h2 mb-6">{tr("Restaurants in")} {city}</h2>
        {restaurants.isLoading && <Spinner />}
        <div className={RESTAURANT_GRID}>
          {restaurants.data?.map((r, i) => <RestaurantCard key={r.id} r={r} index={i} />)}
        </div>
        <p className="mt-6 text-sm text-muted">{tr("You'll be asked to log in or create an account before you order.")}</p>
      </section>

      <footer className="border-t border-line bg-surface">
        <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted`}>
          <span className="num">© {new Date().getFullYear()} {APP_NAME}</span>
          <span>{tr("Restaurant partners and couriers: log in with the account we gave you.")}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => setPartnerForm(true)}>
            {tr("Contact us / Add your restaurant")}
          </button>
        </div>
      </footer>
      {partnerForm && <PartnerForm onClose={closePartnerForm} />}
    </div>
  );
}

export function PublicHeader() {
  return (
    <header className="glass-bar sticky top-0 z-30">
      <div className={`${CONTAINER} flex h-16 items-center justify-between gap-2 sm:gap-4`}>
        <Link to="/" aria-label={tr("{{v0}} home", { v0: APP_NAME })} className="logo-link"><Logo compact /></Link>
        <nav className="flex items-center gap-2">
          <Language />
          <Link to="/login" className="btn btn-ghost btn-sm max-sm:px-2">{tr("Log in")}</Link>
          <Link to="/register" className="btn btn-primary btn-sm max-sm:px-2">{tr("Sign up")}</Link>
        </nav>
      </div>
    </header>
  );
}
