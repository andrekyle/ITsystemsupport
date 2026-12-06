import { useEffect, useState } from "react";
import { loadProfiles } from "../store";
import { isAdminRole, type Profile } from "../types";
import { fetchCloudLearnerData, mergeProfileWithCloud, remoteOnlyProfiles, type CloudLearnerData } from "../lib/directory";
import { ClientAccessPanel } from "../components/ClientAccessPanel";
import "./admin-dashboard.css";
import "./evidence-register.css";

export function EvidenceRegisterPage({ profile }: { profile: Profile }) {
  return isAdminRole(profile.role) ? <ClientRegister /> : <div className="card"><h1>Administrator access required</h1></div>;
}
function ClientRegister() {
  const [cloud, setCloud] = useState<CloudLearnerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void fetchCloudLearnerData().then(data => { if (alive) setCloud(data); })
      .catch(() => { if (alive) setError("Could not load learners. Please retry."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [refresh]);
  const local = loadProfiles();
  const learners = [...local.map(p => mergeProfileWithCloud(p, cloud)), ...(cloud ? remoteOnlyProfiles(local, cloud.profiles) : [])].filter(p => p.role === "Learner").sort((a, b) => a.name.localeCompare(b.name));
  return <div className="admin-overview evidence-register-page">
    <header className="evidence-register-banner">
      <div><span>LEARNING &amp; DEVELOPMENT</span><h1>Client portal</h1></div>
    </header>
    <div className="evidence-register-shell">
      {loading && <p role="status">Loading learners...</p>}
      {error && <div className="card" role="alert"><p>{error}</p><button type="button" className="btn" onClick={() => { setError(""); setRefresh(value => value + 1); }}>Retry</button></div>}
      {!loading && !error && <ClientAccessPanel learners={learners} cloud={cloud} />}
    </div>
  </div>;
}
