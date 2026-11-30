/** Actor and request context for audit entries written by admin routes. */
export function adminContext(req) {
  return {
    actor: { type: 'admin', id: req.user._id, email: req.user.email },
    context: { requestId: req.id, ip: req.ip },
  };
}
