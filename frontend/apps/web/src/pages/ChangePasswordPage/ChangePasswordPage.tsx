import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  FormField,
  PasswordInput,
  formatCountdown,
  useCooldownTimer,
} from "@systrol/ui";
import { useAuth } from "../../auth";
import { apiClient, parseFormError } from "../../api";
import styles from "./ChangePasswordPage.module.css";

export function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const { cooldownSeconds, startCooldown } = useCooldownTimer();

  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    if (!currentPassword) {
      setFieldErrors({ current_password: ["Current password is required."] });
      return;
    }

    if (!newPassword) {
      setFieldErrors({ new_password: ["New password is required."] });
      return;
    }

    if (newPassword.length < 10) {
      setFieldErrors({ new_password: ["Password must be at least 10 characters long."] });
      return;
    }

    if (newPassword !== confirmPassword) {
      setFieldErrors({ confirm_password: ["New passwords do not match."] });
      return;
    }

    setIsSubmitting(true);

    try {
      await apiClient.post("/api/auth/password/change", {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      await refreshUser();
      navigate("/", { replace: true });
    } catch (err) {
      const parsed = parseFormError(
        err,
        ["current_password", "new_password", "confirm_password"],
        "Failed to update password."
      );
      if (parsed.retryAfterSeconds && parsed.retryAfterSeconds > 0) {
        startCooldown(parsed.retryAfterSeconds);
      }
      setFieldErrors(parsed.fieldErrors);
      setGeneralError(parsed.generalError);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>Set New Password</h1>
          <div className={styles.notice}>
            Security requirement: You must establish a personalized password before proceeding to your workspace.
          </div>
        </div>

        {generalError && (
          <div role="alert" className={styles.alertError}>
            {generalError}
            {cooldownSeconds > 0 && (
              <span data-testid="password-cooldown-countdown">
                {" "}
                (Try again in {formatCountdown(cooldownSeconds)})
              </span>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <FormField
            id="current-password"
            label="Current Password"
            error={fieldErrors.current_password?.[0]}
            required
          >
            <PasswordInput
              id="current-password"
              name="current-password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••••••"
              disabled={isSubmitting}
              required
            />
          </FormField>

          <FormField
            id="new-password"
            label="New Password"
            error={fieldErrors.new_password?.[0]}
            required
          >
            <PasswordInput
              id="new-password"
              name="new-password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
              disabled={isSubmitting}
              required
            />
          </FormField>
          <div className={styles.requirements}>
            Must be at least 10 characters, not common, and not similar to your account details.
          </div>

          <FormField
            id="confirm-password"
            label="Confirm New Password"
            error={fieldErrors.confirm_password?.[0]}
            required
          >
            <PasswordInput
              id="confirm-password"
              name="confirm-password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••••••"
              disabled={isSubmitting}
              required
            />
          </FormField>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={isSubmitting}
            disabled={
              isSubmitting ||
              cooldownSeconds > 0 ||
              !currentPassword ||
              !newPassword ||
              !confirmPassword
            }
            className={styles.submitBtn}
          >
            Update Password &amp; Continue
          </Button>
        </form>
      </div>
    </div>
  );
}
