const STUDENT_ALLOWED_PREFIXES = [
  '/dashboard',
  '/categories',
  '/careers',
  '/roadmaps',
  '/topics',
  '/interview',
];

const ADMIN_ALLOWED_PREFIXES = ['/admin', ...STUDENT_ALLOWED_PREFIXES];

function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isSafeInternalPathname(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) {
    return false;
  }
  if (pathname.startsWith('//') || pathname.startsWith('/\\')) {
    return false;
  }
  if (pathname.includes('://') || /[\r\n]/.test(pathname)) {
    return false;
  }
  if (pathname === '/login' || pathname === '/signup') {
    return false;
  }
  return true;
}

/**
 * Resolve a safe post-authentication redirect path permitted for the user's role.
 */
export function resolvePostAuthRedirect(user, fromLocation) {
  const defaultPath = user?.role === 'admin' ? '/admin' : '/dashboard';
  const candidatePath = fromLocation?.pathname;

  if (!isSafeInternalPathname(candidatePath)) {
    return defaultPath;
  }

  const allowedPrefixes =
    user?.role === 'admin' ? ADMIN_ALLOWED_PREFIXES : STUDENT_ALLOWED_PREFIXES;

  const isPermitted = allowedPrefixes.some((prefix) => matchesPrefix(candidatePath, prefix));
  if (!isPermitted) {
    return defaultPath;
  }

  const search = typeof fromLocation?.search === 'string' && fromLocation.search.startsWith('?')
    ? fromLocation.search
    : '';
  return `${candidatePath}${search}`;
}
