import React, { useEffect, useMemo, useState } from "react";
import Dashboard from "../components/Dashboard";
import Login from "../components/Login";
import UploadForm from "../components/UploadForm";
import API from "../services/api";

const TOKEN_KEY = "cybercrimeToken";

function Home() {
  const [token, setToken] = useState(() => window.localStorage.getItem(TOKEN_KEY) || "");
  const [user, setUser] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(false);

  const headers = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : {}),
    [token]
  );

  const handleAuthSuccess = ({ token: nextToken, user: nextUser }) => {
    setToken(nextToken);
    setUser(nextUser);
    window.localStorage.setItem(TOKEN_KEY, nextToken);
  };

  const handleLogout = () => {
    setToken("");
    setUser(null);
    window.localStorage.removeItem(TOKEN_KEY);
  };

  useEffect(() => {
    const hydrateSession = async () => {
      if (!token) {
        return;
      }

      setSessionLoading(true);

      try {
        const response = await API.get("/api/auth/me", { headers });
        setUser(response.data.user);
      } catch (_error) {
        handleLogout();
      } finally {
        setSessionLoading(false);
      }
    };

    hydrateSession();
  }, []);

  return (
    <div className="container">
      <h1>Cybercrime Evidence System</h1>
      <UploadForm />
      {sessionLoading ? (
        <section className="panel">
          <p className="panel-copy">Restoring your session...</p>
        </section>
      ) : user ? (
        <Dashboard token={token} user={user} onLogout={handleLogout} />
      ) : (
        <Login onAuthSuccess={handleAuthSuccess} />
      )}
    </div>
  );
}

export default Home;
