import { useCallback, useState } from "react";
import { Link, Navigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Bike, Camera, ChefHat, MapPin } from "lucide-react";
import { listRestaurants } from "../../api/endpoints";
import { homeFor, useAuth } from "../../auth/AuthContext";
import { Logo } from "../../components/AppShell";
import { RestaurantCard } from "../../components/RestaurantCard";
import { Spinner } from "../../components/ui";
import { APP_NAME } from "../../config";
import { runtimeConfig } from "../../lib/runtimeConfig";
import { PartnerForm } from "./PartnerForm";

/** Public start page. Signed-in users go straight to their own area. */
export function LandingPage() {
  const { user } = useAuth();
  const restaurants = useQuery({ queryKey: ["restaurants", ""], queryFn: () => listRestaurants(), enabled: !user });
  const [partnerForm, setPartnerForm] = useState(false);
  const closePartnerForm = useCallback(() => setPartnerForm(false), []);   // stable: the sheet's effect depends on it
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  const city = runtimeConfig().city;

  return (
    <div className="min-h-full">
      <PublicHeader />
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:py-20">
        <div>
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold">
            <MapPin className="size-4" /> Now delivering in {city}
          </p>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Food from {city}'s best kitchens, <span className="text-primary-dark">at your door</span>.
          </h1>
          <p className="mt-4 max-w-md text-lg text-ink-muted">
            Order in a minute, watch your courier on the map, and get a photo when it's delivered.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className="rounded-xl bg-primary px-5 py-3 font-semibold text-ink hover:bg-primary/90">
              Order now
            </Link>
            <Link to="/login" className="rounded-xl border border-line bg-white px-5 py-3 font-semibold hover:border-primary">
              I have an account
            </Link>
          </div>
        </div>
        <ul className="grid gap-3 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
          {[
            { icon: <ChefHat />, title: "Cooked fresh", text: "The kitchen starts when you order." },
            { icon: <Bike />, title: "Live tracking", text: "See the courier move on the real route, with ETA." },
            { icon: <Camera />, title: "Photo proof", text: "Every delivery is confirmed with a checked photo." },
          ].map((f) => (
            <li key={f.title} className="rounded-[var(--radius-card)] border border-line bg-white p-5">
              <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-accent-soft text-ink [&>svg]:size-5">{f.icon}</span>
              <p className="font-bold">{f.title}</p>
              <p className="mt-1 text-sm text-ink-muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16">
        <h2 className="mb-4 text-2xl font-bold">Restaurants in {city}</h2>
        {restaurants.isLoading && <Spinner />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.data?.map((r) => <RestaurantCard key={r.id} r={r} />)}
        </div>
        <p className="mt-3 text-sm text-ink-muted">You'll be asked to log in or create an account before you order.</p>
      </section>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-ink-muted">
          <span>© {new Date().getFullYear()} {APP_NAME}</span>
          <span>Restaurant partners and couriers: log in with the account we gave you.</span>
          <button className="font-semibold text-primary-dark hover:underline" onClick={() => setPartnerForm(true)}>
            Contact us / Add your restaurant
          </button>
        </div>
      </footer>
      {partnerForm && <PartnerForm onClose={closePartnerForm} />}
    </div>
  );
}

export function PublicHeader() {
  return (
    <header className="border-b border-line bg-white/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
        <Link to="/" aria-label={`${APP_NAME} home`}><Logo /></Link>
        <nav className="flex items-center gap-2 text-sm font-semibold">
          <Link to="/login" className="rounded-xl px-3 py-2 hover:bg-primary-soft">Log in</Link>
          <Link to="/register" className="rounded-xl bg-primary px-3 py-2 text-ink">Sign up</Link>
        </nav>
      </div>
    </header>
  );
}
