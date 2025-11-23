import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Welcome from "@/pages/welcome";
import Home from "@/pages/home";
import FollowUp from "@/pages/follow-up";
import Spiritual from "@/pages/spiritual";
import Community from "@/pages/community";
import Safety from "@/pages/safety";
import Profile from "@/pages/profile";
import EmergencyContact from "@/pages/emergency-contact";
import Habits from "@/pages/habits";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Welcome} />
      <Route path="/dashboard" component={Home} />
      <Route path="/emergency-contact" component={EmergencyContact} />
      <Route path="/follow-up" component={FollowUp} />
      <Route path="/spiritual" component={Spiritual} />
      <Route path="/habits" component={Habits} />
      <Route path="/community" component={Community} />
      <Route path="/safety" component={Safety} />
      <Route path="/profile" component={Profile} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
