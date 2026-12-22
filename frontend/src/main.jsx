import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";
import Layout from "./components/Layout";
import Account from "./pages/Account";
import Advisor from "./pages/Advisor";
import Calculator from "./pages/Calculator";
import Contact from "./pages/Contact";
import Home from "./pages/Home";
import Mandi from "./pages/Mandi";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import Weather from "./pages/Weather";
import "./styles/app.css";

function App() {
  const [user, setUser] = useState(null);
  useEffect(() => auth ? onAuthStateChanged(auth, setUser) : undefined, []);
  return <BrowserRouter><Routes><Route element={<Layout user={user} />}><Route index element={<Home />} /><Route path="mandi" element={<Mandi />} /><Route path="weather" element={<Weather />} /><Route path="calculator" element={<Calculator />} /><Route path="advisor" element={<Advisor user={user} />} /><Route path="account" element={<Account user={user} onAuthChange={setUser} />} /><Route path="contact" element={<Contact />} /><Route path="privacy" element={<Privacy />} /><Route path="terms" element={<Terms />} /><Route path="*" element={<section className="page wrap"><h1>Page not found</h1><a href="/">Return home</a></section>} /></Route></Routes></BrowserRouter>;
}

createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>);
