import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Skeleton } from "../components/ui";
import { useAuth } from "./auth";

export default function RequireAuth() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === "loading") {
    return (
      <div className="wrap page">
        <Skeleton lines={5} />
      </div>
    );
  }
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/sign-in?next=${next}`} replace />;
  }
  return <Outlet />;
}
