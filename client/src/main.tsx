import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Account, PasswordRecovery, Preferences } from "./account.js";
import { Chat } from "./chat.js";
import { Evaluations, Integration } from "./integration.js";
import { CartPage, Explore, MenuPage, Orders, Tracking } from "./shop.js";
import { Landing, Protected, Shell } from "./shell.js";
import { StoreProvider } from "./state.js";
import { Groups, GroupPage } from "./groups.js";
import { GroupInvite } from "./group-invite.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<StrictMode><BrowserRouter><StoreProvider><Routes>
  <Route path="/" element={<Landing />} />
  <Route path="/login" element={<Account key="login" signup={false} />} />
  <Route path="/signup" element={<Account key="signup" signup />} />
  <Route path="/forgot-password" element={<PasswordRecovery key="forgot" />} />
  <Route path="/reset-password" element={<PasswordRecovery key="reset" reset />} />
  <Route path="/group-invite" element={<GroupInvite />} />
  <Route path="/integration" element={<Integration />} />
  <Route path="/evaluations" element={<Evaluations />} />
  <Route element={<Protected allowIncomplete />}><Route path="/onboarding" element={<Preferences onboarding />} /></Route>
  <Route element={<Protected />}><Route element={<Shell />}>
    <Route path="/genie/:id?" element={<Chat />} />
    <Route path="/explore" element={<Explore />} />
    <Route path="/explore/:id" element={<MenuPage />} />
    <Route path="/profile" element={<Preferences />} />
    <Route path="/cart" element={<CartPage />} />
    <Route path="/orders" element={<Orders />} />
    <Route path="/orders/:id" element={<Tracking />} />
    <Route path="/groups" element={<Groups />} />
    <Route path="/groups/:id" element={<GroupPage />} />
  </Route></Route>
  <Route path="*" element={<main className="center-card"><h1>Page not found</h1><Link className="button" to="/">Back to Twiggy Genie</Link></main>} />
</Routes></StoreProvider></BrowserRouter></StrictMode>);
