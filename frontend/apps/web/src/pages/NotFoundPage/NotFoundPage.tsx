import { Link, useNavigate } from "react-router-dom";
import { Button, EmptyState, IconSearch } from "@systrol/ui";

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "60vh", padding: "var(--space-6)" }}>
      <EmptyState
        icon={<IconSearch size={36} />}
        title="404 - Page Not Found"
        description="The page you requested could not be found."
        action={
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", justifyContent: "center" }}>
            <Button variant="secondary" onClick={() => navigate(-1)}>
              Go Back
            </Button>
            <Link to="/">
              <Button variant="primary">Back to Dashboard</Button>
            </Link>
          </div>
        }
      />
    </div>
  );
}
