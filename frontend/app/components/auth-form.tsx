"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, type AuthUser } from "../lib/api";
import {
  isValidEmail,
  isValidName,
  isValidPhone,
  sanitizePhoneInput,
} from "../lib/validation";

export default function AuthForm({ admin = false }: { admin?: boolean }) {
  const [register, setRegister] = useState(false);
  const [show, setShow] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (!isValidPhone(phone)) {
      setError("Phone number must be 10 digits");
      return;
    }
    if (register && !admin) {
      if (!isValidName(name)) {
        setError("Organisation name must be at least 2 characters");
        return;
      }
      if (!isValidEmail(email)) {
        setError("Please enter a valid email address");
        return;
      }
    }

    setLoading(true);

    try {
      const endpoint = admin
        ? "/auth/admin/login"
        : register
          ? "/auth/register"
          : "/auth/login";

      const payload = admin
        ? { phone, password }
        : register
          ? { name, phone, email, password }
          : { phone, password };

      const data = await apiFetch<{ success: boolean; user: AuthUser }>(
        endpoint,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      );

      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(
          "lgc_verified_role",
          data.user.role === "admin" ? "ADMIN" : "ORGANISER",
        );
      }

      router.push(data.user.role === "admin" ? "/admin" : "/organiser");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <div className="logo">
          <i>⌘</i>The Fund Manager
        </div>
        <div>
          <small>GAME MANAGEMENT, SIMPLIFIED</small>
          <h1>
            Make every game
            <br />
            count.
          </h1>
          <p>
            Manage players, payments and games from one beautifully simple
            place.
          </p>
        </div>
        <span>© 2026 The Fund Manager</span>
      </section>

      <section className="auth-side">
        <div className="auth-card">
          <Link href={admin ? "/login" : "/admin/login"} className="portal-link">
            {admin ? "Organiser login →" : "Admin login →"}
          </Link>
          <div className="key-icon">{admin ? "★" : "✦"}</div>
          <h2>
            {admin
              ? "Admin sign in"
              : register
                ? "Create organiser account"
                : "Welcome back"}
          </h2>
          <p className="subtext">
            {admin
              ? "Sign in with your predefined administrator credentials."
              : register
                ? "Create an account to manage your games."
                : "Sign in to your organiser workspace."}
          </p>

          {!admin && (
            <div className="auth-switch">
              <button
                type="button"
                className={!register ? "selected" : ""}
                onClick={() => {
                  setRegister(false);
                  setError("");
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                className={register ? "selected" : ""}
                onClick={() => {
                  setRegister(true);
                  setError("");
                }}
              >
                Register
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              style={{
                marginBottom: "14px",
                padding: "10px 12px",
                borderRadius: "7px",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={submit}>
            {register && !admin && (
              <label>
                <span>
                  Organisation name <span style={{ color: "#e11d48" }}>*</span>
                </span>
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your organisation"
                />
              </label>
            )}
            <label>
              <span>
                Phone number <span style={{ color: "#e11d48" }}>*</span>
              </span>
              <input
                required
                type="tel"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                placeholder="Enter your phone number"
              />
            </label>
            {register && !admin && (
              <label>
                <span>
                  Email address <span style={{ color: "#e11d48" }}>*</span>
                </span>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </label>
            )}
            <label>
              <span>
                Password <span style={{ color: "#e11d48" }}>*</span>
              </span>
              <div className="password">
                <input
                  required
                  minLength={8}
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                />
                <button type="button" onClick={() => setShow(!show)}>
                  {show ? "Hide" : "Show"}
                </button>
              </div>
            </label>

            {!register && !admin && (
              <button className="forgot" type="button">
                Forgot password?
              </button>
            )}

            <button className="submit" type="submit" disabled={loading}>
              {loading
                ? "Please wait..."
                : admin
                  ? "Sign in as admin"
                  : register
                    ? "Create account"
                    : "Sign in"}{" "}
              <b>→</b>
            </button>
          </form>

          {admin && (
            <p className="locked-note">
              Admin accounts are issued by the system owner. Registration is not
              available.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
