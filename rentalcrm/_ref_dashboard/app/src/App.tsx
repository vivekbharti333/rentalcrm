import { Navigate, Route, Routes } from "react-router";
import Login from "@/pages/Login";
import Handoff from "@/pages/Handoff";
import Dashboard from "@/pages/Dashboard";
import Leads from "@/pages/Leads";
import AgentDetail from "@/pages/AgentDetail";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/handoff" element={<Handoff />} />
      <Route path="/" element={<Dashboard />} />
      <Route path="/leads" element={<Leads />} />
      <Route path="/agent/:pseudo" element={<AgentDetail />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
