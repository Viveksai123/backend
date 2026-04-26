import React, { useState } from "react";
import API, { API_BASE_URL } from "../services/api";

function Login({ onAuthSuccess }) {
  const [form, setForm] = useState({
    email: "",
    password: "",
    role: "analyst",
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const updateField = (key, value) => {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const payload = {
        email: form.email,
        password: form.password,
      };

      if (form.role) {
        payload.role = form.role;
      }

      const response = await API.post("/api/auth/login", payload);
      onAuthSuccess(response.data);
      setMessage("Login successful.");
    } catch (error) {
      console.error(error);
      if (error?.code === "ERR_NETWORK") {
        setMessage(
          `Cannot reach the backend API at ${API_BASE_URL}. Start the Node backend and try again.`
        );
      } else {
        setMessage(error?.response?.data?.message || "Login failed.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="panel">
      <h2>Reviewer Login</h2>
      <p className="panel-copy">
        Sign in as an analyst or investigator to choose work from the case and evidence lists.
      </p>
      <form onSubmit={handleSubmit}>
        <input
          type="email"
          value={form.email}
          onChange={(event) => updateField("email", event.target.value)}
          placeholder="Email"
        />
        <input
          type="password"
          value={form.password}
          onChange={(event) => updateField("password", event.target.value)}
          placeholder="Password"
        />
        <select
          value={form.role}
          onChange={(event) => updateField("role", event.target.value)}
        >
          <option value="analyst">Analyst</option>
          <option value="investigator">Investigator</option>
          <option value="user">User</option>
        </select>
        <button type="submit" disabled={loading}>
          {loading ? "Signing In..." : "Login"}
        </button>
      </form>
      {message && <div className="result">{message}</div>}
    </section>
  );
}

export default Login;
