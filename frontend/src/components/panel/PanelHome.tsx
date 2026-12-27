import { Navigate } from "react-router-dom";
import { useMe } from "../../app/useMe";
import { ErrorNotice, Skeleton } from "../ui";
import { PANEL_OF } from "./roles";

/** /panel leads to the panel of the account's own role. */
export default function PanelHome() {
  const me = useMe();
  if (me.data) return <Navigate to={`/panel/${PANEL_OF[me.data.role]}`} replace />;
  return (
    <div className="wrap page">
      {me.isError ? <ErrorNotice error={me.error} onRetry={() => me.refetch()} /> : <Skeleton lines={5} />}
    </div>
  );
}
