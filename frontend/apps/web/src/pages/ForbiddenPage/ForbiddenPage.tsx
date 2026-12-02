import { Link, useNavigate } from "react-router-dom";
import { Button, EmptyState, IconShieldAlert } from "@systrol/ui";

export function ForbiddenPage() {
  const navigate = useNavigate();

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "60vh", padding: "var(--space-6)" }}>
      <EmptyState
        icon={<IconShieldAlert size={36} />}
        title="403 - Access Forbidden"
        description="You do not have permission to access this page."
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
