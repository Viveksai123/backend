import React, { useEffect, useMemo, useState } from "react";
import API from "../services/api";

function Dashboard({ token, user, onLogout }) {
  const [cases, setCases] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const headers = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : {}),
    [token]
  );

  const isReviewer =
    user?.role === "analyst" || user?.role === "investigator";

  const loadBoard = async () => {
    if (!token) {
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const [casesRes, reportsRes] = await Promise.all([
        API.get("/api/cases", { headers }),
        API.get("/api/reports", { headers }),
      ]);

      setCases(casesRes.data.cases || []);
      setReports(reportsRes.data.reports || []);
    } catch (error) {
      console.error(error);
      setMessage(error?.response?.data?.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBoard();
  }, [token]);

  const claimCase = async (caseId) => {
    setLoading(true);
    setMessage("");

    try {
      await API.post(`/api/cases/${caseId}/claim`, {}, { headers });
      setMessage(`Claimed case ${caseId}.`);
      await loadBoard();
    } catch (error) {
      console.error(error);
      setMessage(error?.response?.data?.message || "Unable to claim case.");
      setLoading(false);
    }
  };

  const claimEvidence = async (evidenceId) => {
    setLoading(true);
    setMessage("");

    try {
      await API.post(`/api/reports/${evidenceId}/claim`, {}, { headers });
      setMessage(`Claimed evidence ${evidenceId}.`);
      await loadBoard();
    } catch (error) {
      console.error(error);
      setMessage(error?.response?.data?.message || "Unable to claim evidence.");
      setLoading(false);
    }
  };

  const linkedCaseMap = new Map(cases.map((item) => [item.id, item]));

  return (
    <section className="dashboard">
      <div className="panel">
        <div className="record-header">
          <div>
            <h2>Reviewer Board</h2>
            <p className="panel-copy">
              Signed in as <strong>{user?.name}</strong> ({user?.role})
            </p>
          </div>
          <button type="button" className="secondary-button" onClick={onLogout}>
            Logout
          </button>
        </div>
        {!isReviewer && (
          <div className="warning-banner">
            This selection feature is available for analyst and investigator roles.
          </div>
        )}
        <button type="button" onClick={loadBoard} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh Lists"}
        </button>
        {message && <div className="result">{message}</div>}
      </div>

      <div className="board-grid">
        <div className="panel">
          <h3>Case List</h3>
          {cases.length === 0 ? (
            <p className="empty-state">No cases loaded yet.</p>
          ) : (
            <div className="card-list">
              {cases.map((item) => {
                const assignee =
                  user?.role === "analyst"
                    ? item.analystName
                    : item.investigatorName;
                const canClaim =
                  isReviewer &&
                  (assignee === "Unassigned" ||
                    assignee === "Pending assignment" ||
                    assignee === user?.name);

                return (
                  <article className="record-card" key={item.id}>
                    <div className="record-header">
                      <strong>{item.id}</strong>
                      <span className="record-badge">{item.status}</span>
                    </div>
                    <p>{item.name}</p>
                    <p className="record-meta">Priority: {item.priority}</p>
                    <p className="record-meta">Analyst: {item.analystName}</p>
                    <p className="record-meta">Investigator: {item.investigatorName}</p>
                    <button
                      type="button"
                      onClick={() => claimCase(item.id)}
                      disabled={loading || !canClaim}
                    >
                      {canClaim ? "Choose This Case" : "Unavailable"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel">
          <h3>Evidence List</h3>
          {reports.length === 0 ? (
            <p className="empty-state">No evidence records loaded yet.</p>
          ) : (
            <div className="card-list">
              {reports.map((item) => {
                const linkedCase = linkedCaseMap.get(item.caseId);
                const assignee =
                  user?.role === "analyst"
                    ? linkedCase?.analystName || "Unassigned"
                    : linkedCase?.investigatorName || "Unassigned";
                const canClaim =
                  isReviewer &&
                  item.caseId &&
                  (assignee === "Unassigned" ||
                    assignee === "Pending assignment" ||
                    assignee === user?.name);

                return (
                  <article className="record-card" key={item.id}>
                    <div className="record-header">
                      <strong>{item.blockchainEvidenceId}</strong>
                      <span className="record-badge">{item.category || "Evidence"}</span>
                    </div>
                    <p>{item.text || "No description provided."}</p>
                    <p className="record-meta">Prediction: {item.prediction || "N/A"}</p>
                    <p className="record-meta">Linked case: {item.caseId || "Not linked"}</p>
                    <p className="record-meta">Analyst: {linkedCase?.analystName || "Unassigned"}</p>
                    <p className="record-meta">
                      Investigator: {linkedCase?.investigatorName || "Unassigned"}
                    </p>
                    <button
                      type="button"
                      onClick={() => claimEvidence(item.blockchainEvidenceId)}
                      disabled={loading || !canClaim}
                    >
                      {canClaim ? "Choose From Evidence List" : "Unavailable"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default Dashboard;
