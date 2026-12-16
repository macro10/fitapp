import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dumbbell, Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { cn } from "../lib/utils";
import { GENDERS } from "../utils/gender";
import { pendingInvite, postAuthPath } from "../utils/inviteLink";

export const MIN_PASSWORD_LENGTH = 8;

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NETWORK_ERROR = "Can't reach the server. Check your connection and try again.";

const firstMessage = (value) => (Array.isArray(value) ? value[0] : value);

// Login failures: 401 from simplejwt = wrong credentials.
export function loginErrorMessage(err) {
  if (!err?.response) return NETWORK_ERROR;
  if (err.response.status === 401) return "Incorrect username or password.";
  return GENERIC_ERROR;
}

// Register failures: 400 with {error: {fields: {username: [...], password: [...], gender: [...]}}}
// (see backend custom_exception_handler).
export function registerErrors(err) {
  if (!err?.response) return { form: NETWORK_ERROR };
  const data = err.response.data?.error?.fields;
  if (err.response.status === 400 && data && typeof data === "object") {
    const genderMsg = firstMessage(data.gender);
    // Its username message only tells pages from before gender was asked to reload.
    if (genderMsg) return { gender: genderMsg };
    const out = {};
    const usernameMsg = firstMessage(data.username);
    if (usernameMsg) {
      out.username = /already exists|taken/i.test(usernameMsg)
        ? "That username is taken. Try another."
        : usernameMsg;
    }
    const passwordMsg = firstMessage(data.password);
    if (passwordMsg) out.password = passwordMsg;
    if (out.username || out.password) return out;
  }
  return { form: "Couldn't create your account. Please try again." };
}

function validate(mode, { username, password, confirm, gender }) {
  const errors = {};
  if (!username.trim()) errors.username = "Enter a username.";
  if (!password) {
    errors.password = "Enter a password.";
  } else if (mode === "register" && password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (mode === "register") {
    if (!confirm) errors.confirm = "Confirm your password.";
    else if (password && confirm !== password) errors.confirm = "Passwords don't match.";
    if (!gender) errors.gender = "Choose female or male.";
  }
  return errors;
}

// Fixed-height slot under each field so errors never shift the layout.
function FieldMessage({ id, error, hint }) {
  return (
    <p
      id={id}
      role={error ? "alert" : undefined}
      className={cn("min-h-[1.25rem] text-sm leading-5", error ? "text-destructive" : "text-muted-foreground")}
    >
      {error || hint || ""}
    </p>
  );
}

function Field({ id, label, error, hint, children }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      <FieldMessage id={`${id}-msg`} error={error} hint={hint} />
    </div>
  );
}

function PasswordInput({ id, value, onChange, show, onToggle, error, autoComplete }) {
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-msg`}
        className={cn("h-12 pr-12 text-base", error && "border-destructive")}
      />
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      )}
    </div>
  );
}

function GenderChoice({ value, onChange, error }) {
  return (
    <div className="grid gap-1.5">
      <span id="auth-gender-label" className="text-sm font-medium leading-none">Gender</span>
      <div
        role="radiogroup"
        aria-labelledby="auth-gender-label"
        aria-describedby="auth-gender-msg"
        aria-required="true"
        aria-invalid={error ? true : undefined}
        className="grid grid-cols-2 gap-2"
      >
        {GENDERS.map((option) => (
          <label key={option.value} className="relative cursor-pointer">
            <input
              type="radio"
              name="gender"
              value={option.value}
              checked={value === option.value}
              onChange={onChange}
              className="peer sr-only"
            />
            <span
              className={cn(
                "flex h-12 items-center justify-center rounded-md border border-input text-base transition-colors",
                "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground",
                "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
                error && "border-destructive"
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
      <FieldMessage id="auth-gender-msg" error={error} hint="Picks your body figure. Only you see it." />
    </div>
  );
}

export default function AuthPage() {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [gender, setGender] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const { login, register, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) navigate(postAuthPath(), { replace: true });
  }, [isAuthenticated, navigate]);

  const isLogin = mode === "login";
  const [invited] = useState(() => !!pendingInvite());

  const switchMode = (next) => {
    if (next === mode || submittingRef.current) return;
    setMode(next);
    setErrors({});
    setConfirm("");
  };

  // Clear a field's error as soon as the user edits it.
  const edit = (setter, key) => (e) => {
    setter(e.target.value);
    // Editing either password also clears a stale mismatch error.
    const keys = key === "password" ? [key, "confirm"] : [key];
    setErrors((prev) =>
      keys.some((k) => prev[k]) || prev.form
        ? { ...prev, ...Object.fromEntries(keys.map((k) => [k, undefined])), form: undefined }
        : prev
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const found = validate(mode, { username, password, confirm, gender });
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    setErrors({});
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (isLogin) await login(username.trim(), password);
      else await register(username.trim(), password, gender);
      navigate(postAuthPath(), { replace: true });
    } catch (err) {
      if (err?.accountCreated) {
        // Registered but auto-login failed: send them to Login with the username kept.
        setMode("login");
        setConfirm("");
        setErrors({ form: "Account created. Please sign in." });
      } else {
        setErrors(isLogin ? { form: loginErrorMessage(err) } : registerErrors(err));
      }
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const fieldProps = (id, key) => ({
    id,
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": `${id}-msg`,
    className: cn("h-12 text-base", errors[key] && "border-destructive"),
  });

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background px-6 pt-[env(safe-area-inset-top,0px)] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
      {/* Branding fills the top; the form sits in the lower half for thumb reach. */}
      <header className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Dumbbell className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight">FitApp</h1>
        <p className="text-muted-foreground">Log every set. See every gain.</p>
        {invited && (
          <p role="status" className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm">
            Sign in or create an account to accept your friend's invite.
          </p>
        )}
      </header>

      <div className="mx-auto w-full max-w-sm">
        <div role="tablist" aria-label="Account" className="mb-6 grid grid-cols-2 rounded-lg bg-muted p-1">
          {[
            ["login", "Login"],
            ["register", "Register"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => switchMode(value)}
              className={cn(
                "h-11 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                mode === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} noValidate className="grid gap-2" aria-label={isLogin ? "Sign in" : "Create account"}>
          <Field id="auth-username" label="Username" error={errors.username}>
            <Input
              {...fieldProps("auth-username", "username")}
              value={username}
              onChange={edit(setUsername, "username")}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </Field>

          <Field
            id="auth-password"
            label="Password"
            error={errors.password}
            hint={isLogin ? null : `At least ${MIN_PASSWORD_LENGTH} characters.`}
          >
            <PasswordInput
              id="auth-password"
              value={password}
              onChange={edit(setPassword, "password")}
              show={showPassword}
              onToggle={() => setShowPassword((s) => !s)}
              error={errors.password}
              autoComplete={isLogin ? "current-password" : "new-password"}
            />
          </Field>

          {!isLogin && (
            <Field id="auth-confirm" label="Confirm password" error={errors.confirm}>
              <PasswordInput
                id="auth-confirm"
                value={confirm}
                onChange={edit(setConfirm, "confirm")}
                show={showPassword}
                error={errors.confirm}
                autoComplete="new-password"
              />
            </Field>
          )}

          {!isLogin && <GenderChoice value={gender} onChange={edit(setGender, "gender")} error={errors.gender} />}

          <p role={errors.form ? "alert" : undefined} className="min-h-[1.25rem] text-center text-sm leading-5 text-destructive">
            {errors.form || ""}
          </p>

          <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={submitting} aria-busy={submitting}>
            {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
            {submitting
              ? isLogin ? "Signing in…" : "Creating account…"
              : isLogin ? "Sign in" : "Create account"}
          </Button>
        </form>
      </div>
    </div>
  );
}
