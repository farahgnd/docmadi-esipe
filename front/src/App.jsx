import { Routes, Route, Navigate } from "react-router-dom";
import {
  LayoutDashboard, ClipboardPlus, LineChart, Pill, Bell, MessageCircle, BookOpen, Brain, UserRound,
  Users, UserPlus, TriangleAlert, CalendarDays, CircleHelp, KeyRound, ScrollText, FileText, ShieldCheck,
} from "lucide-react";

import AppShell from "./components/AppShell.jsx";
import RequireRole from "./auth/RequireRole.jsx";
import { getRole, HOME_BY_ROLE } from "./auth/session.js";

import Register from "./pages/auth/Register.jsx";
import Login from "./pages/auth/Login.jsx";
import ForgotPassword from "./pages/auth/ForgotPassword.jsx";
import ResetPassword from "./pages/auth/ResetPassword.jsx";

import Dashboard from "./pages/patient/Dashboard.jsx";
import Entry from "./pages/patient/Entry.jsx";
import Results from "./pages/patient/Results.jsx";
import Treatment from "./pages/patient/Treatment.jsx";
import Agenda from "./pages/patient/Agenda.jsx";
import Notifications from "./pages/patient/Notifications.jsx";
import Messages from "./pages/patient/Messages.jsx";
import Library from "./pages/patient/Library.jsx";
import Quiz from "./pages/patient/Quiz.jsx";
import Faq from "./pages/patient/Faq.jsx";
import Profile from "./pages/patient/Profile.jsx";

import Patients from "./pages/caregiver/Patients.jsx";
import Invite from "./pages/caregiver/Invite.jsx";
import PatientFile from "./pages/caregiver/PatientFile.jsx";
import Alerts from "./pages/caregiver/Alerts.jsx";
import CaregiverMessages from "./pages/caregiver/Messages.jsx";
import CaregiverAgenda from "./pages/caregiver/Agenda.jsx";

import AdminDashboard from "./pages/admin/AdminDashboard.jsx";
import AdminUsers from "./pages/admin/Users.jsx";
import UserForm from "./pages/admin/UserForm.jsx";
import Roles from "./pages/admin/Roles.jsx";
import AuditLogs from "./pages/admin/AuditLogs.jsx";
import Contents from "./pages/admin/Contents.jsx";
import Security from "./pages/admin/Security.jsx";

const patientNav = [
  { section: "Mon suivi" },
  { to: "/patient/accueil", label: "Accueil", icon: LayoutDashboard },
  { to: "/patient/saisie", label: "Saisie", icon: ClipboardPlus },
  { to: "/patient/resultats", label: "Résultats", icon: LineChart },
  { to: "/patient/traitement", label: "Traitement", icon: Pill },
  { to: "/patient/rendez-vous", label: "Rendez-vous", icon: CalendarDays },
  { section: "Échanges" },
  { to: "/patient/notifications", label: "Notifications", icon: Bell },
  { to: "/patient/messagerie", label: "Messagerie", icon: MessageCircle },
  { section: "S'informer" },
  { to: "/patient/bibliotheque", label: "Bibliothèque", icon: BookOpen },
  { to: "/patient/quiz", label: "Quiz", icon: Brain },
  { to: "/patient/faq", label: "FAQ", icon: CircleHelp },
  { section: "Compte" },
  { to: "/patient/profil", label: "Mon profil", icon: UserRound },
];

const caregiverNav = [
  { to: "/soignant/patients", label: "Mes patients", icon: Users },
  { to: "/soignant/alertes", label: "Alertes", icon: TriangleAlert },
  { to: "/soignant/messagerie", label: "Messagerie", icon: MessageCircle },
  { to: "/soignant/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/soignant/inviter", label: "Inviter un patient", icon: UserPlus },
];

const adminNav = [
  { to: "/admin/tableau-de-bord", label: "Tableau de bord", icon: LayoutDashboard },
  { section: "Accès" },
  { to: "/admin/utilisateurs", label: "Utilisateurs", icon: Users },
  { to: "/admin/roles", label: "Rôles et droits", icon: KeyRound },
  { to: "/admin/journaux", label: "Journaux d'accès", icon: ScrollText },
  { section: "Plateforme" },
  { to: "/admin/contenus", label: "Contenus", icon: FileText },
  { to: "/admin/securite", label: "Sécurité", icon: ShieldCheck },
];

function Home() {
  const role = getRole();
  return <Navigate to={role ? HOME_BY_ROLE[role] : "/connexion"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />

      {/* Authentification (public) */}
      <Route path="/inscription/:token" element={<Register />} />
      <Route path="/connexion" element={<Login />} />
      <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
      <Route path="/reinitialiser/:token" element={<ResetPassword />} />

      {/* Espace patient */}
      <Route element={<RequireRole role="patient" />}>
        <Route path="/patient" element={<AppShell items={patientNav} roleLabel="Patient" />}>
          <Route index element={<Navigate to="accueil" replace />} />
          <Route path="accueil" element={<Dashboard />} />
          <Route path="saisie" element={<Entry />} />
          <Route path="resultats" element={<Results />} />
          <Route path="traitement" element={<Treatment />} />
          <Route path="rendez-vous" element={<Agenda />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="messagerie" element={<Messages />} />
          <Route path="bibliotheque" element={<Library />} />
          <Route path="quiz" element={<Quiz />} />
          <Route path="faq" element={<Faq />} />
          <Route path="profil" element={<Profile />} />
        </Route>
      </Route>

      {/* Espace soignant */}
      <Route element={<RequireRole role="soignant" />}>
        <Route path="/soignant" element={<AppShell items={caregiverNav} roleLabel="Soignant" />}>
          <Route index element={<Navigate to="patients" replace />} />
          <Route path="patients" element={<Patients />} />
          <Route path="patients/:id" element={<PatientFile />} />
          <Route path="alertes" element={<Alerts />} />
          <Route path="messagerie" element={<CaregiverMessages />} />
          <Route path="agenda" element={<CaregiverAgenda />} />
          <Route path="inviter" element={<Invite />} />
        </Route>
      </Route>

      {/* Espace administrateur */}
      <Route element={<RequireRole role="admin" />}>
        <Route path="/admin" element={<AppShell items={adminNav} roleLabel="Administrateur" />}>
          <Route index element={<Navigate to="tableau-de-bord" replace />} />
          <Route path="tableau-de-bord" element={<AdminDashboard />} />
          <Route path="utilisateurs" element={<AdminUsers />} />
          <Route path="utilisateurs/nouveau" element={<UserForm />} />
          <Route path="utilisateurs/:id" element={<UserForm />} />
          <Route path="roles" element={<Roles />} />
          <Route path="journaux" element={<AuditLogs />} />
          <Route path="contenus" element={<Contents />} />
          <Route path="securite" element={<Security />} />
        </Route>
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  );
}
