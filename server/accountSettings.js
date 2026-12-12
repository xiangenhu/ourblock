// Authenticated, metadata-only view for the centrally maintained account panel.
export function createAccountSettings({ getUser, modelStatus, isAdmin }) {
  return async function accountSettings(req, res, next) {
    try {
      if (!req.userId) return res.status(401).json({ error: 'Sign in to view your settings.' });
      const user = await getUser(req.userId);
      if (!user) return res.status(401).json({ error: 'Sign in again to view your settings.' });
      const model = modelStatus();
      const id = model.configured ? model.vendor + ':' + model.model : null;
      res.set('Cache-Control', 'private, no-store');
      res.json({
        account: { id: user.id, name: user.name, email: user.email, role: user.role || 'resident', isAdmin: isAdmin(user.email) },
        appModels: {
          models: id ? [{ id, displayName: model.vendor + ' · ' + model.model, available: true, locked: true, source: 'app' }] : [],
          current: id,
          disabledReason: 'The application administrator manages the app-provided model.',
          message: 'The administrator manages the native app model. Manage personal text and speech defaults in Profile & AI.'
        }
      });
    } catch (error) { next(error); }
  };
}
