import { useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Skeleton } from "../components/ui";
import { useAuth } from "./auth";

export default function RequireAuth() {
  const { status, user } = useAuth();
  const location = useLocation();
  const [wasSignedIn, setWasSignedIn] = useState(false);
  if (user && !wasSignedIn) setWasSignedIn(true);
  if (status === "loading") {
    return (
      <div className="wrap page">
        <Skeleton lines={5} />
      </div>
    );
  }
  // Somebody who just signed out wants to leave, not to sign in again.
  if (!user && wasSignedIn) return <Navigate to="/" replace />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/sign-in?next=${next}`} replace />;
  }
  return <Outlet />;
}
