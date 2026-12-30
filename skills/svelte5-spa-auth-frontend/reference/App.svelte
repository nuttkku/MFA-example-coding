<script>
  import { onMount } from 'svelte';
  import Router, { replace } from 'svelte-spa-router';
  import { wrap } from 'svelte-spa-router/wrap';
  import { authStore } from './lib/stores/auth.js';
  import { authGuard, passwordCurrentGuard, adminGuard, userManagementReadGuard } from './lib/guards.js';
  import Navbar from './components/Navbar.svelte';

  import Login from './pages/Login.svelte';
  import Setup2FA from './pages/Setup2FA.svelte';
  import Verify2FA from './pages/Verify2FA.svelte';
  import BackupCodes from './pages/BackupCodes.svelte';
  import ChangePassword from './pages/ChangePassword.svelte';
  import Dashboard from './pages/Dashboard.svelte';
  import Profile from './pages/Profile.svelte';
  import AdminUsers from './pages/AdminUsers.svelte';
  import AdminAuditLog from './pages/AdminAuditLog.svelte';
  import Unauthorized from './pages/Unauthorized.svelte';
  import NotFound from './pages/NotFound.svelte';

  const signedIn = [authGuard, passwordCurrentGuard];

  const routes = {
    // Has no page of its own: the condition always fails, and the handler below
    // forwards to the dashboard or the login page.
    '/': wrap({ component: Dashboard, conditions: [() => false] }),
    '/login': Login,
    '/2fa/setup': Setup2FA,
    '/2fa/verify': Verify2FA,
    '/2fa/backup-codes': wrap({ component: BackupCodes, conditions: [authGuard] }),
    '/change-password': wrap({ component: ChangePassword, conditions: [authGuard] }),
    '/dashboard': wrap({ component: Dashboard, conditions: signedIn }),
    '/profile': wrap({ component: Profile, conditions: signedIn }),
    '/admin/users': wrap({ component: AdminUsers, conditions: [...signedIn, userManagementReadGuard] }),
    '/admin/audit-logs': wrap({ component: AdminAuditLog, conditions: [...signedIn, adminGuard] }),
    '/unauthorized': Unauthorized,
    '*': NotFound,
  };

  let ready = $state(false);

  onMount(async () => {
    await authStore.refresh();
    ready = true;
  });

  // replace, not push: otherwise Back returns to the guarded page and bounces
  // straight forward again.
  function handleConditionsFailed({ location }) {
    if ($authStore.status !== 'authenticated') return replace('/login');
    if ($authStore.user?.mustChangePassword) return replace('/change-password');
    return replace(location === '/' ? '/dashboard' : '/unauthorized');
  }
</script>

<Navbar />

{#if ready}
  <!-- svelte-spa-router 5 takes callback props instead of on: component events -->
  <Router {routes} onConditionsFailed={handleConditionsFailed} />
{:else}
  <div class="center">Loading…</div>
{/if}
