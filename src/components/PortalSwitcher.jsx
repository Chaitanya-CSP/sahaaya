function PortalSwitcher({
  activeView,
  canAccessResponder,
  canAccessAdmin,
  onSelectView,
}) {
  if (!canAccessResponder && !canAccessAdmin) {
    return null;
  }

  const portals = [
    {
      id: "citizen",
      label: "Citizen",
      description: "SOS, GPS & contacts",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z" />
        </svg>
      ),
    },
  ];

  if (canAccessResponder) {
    portals.push({
      id: "responder",
      label: "Responder",
      description: "Live incidents & map",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2 4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3Zm1 14h-2v-3H8v-2h3V8h2v3h3v2h-3v3Z" />
        </svg>
      ),
    });
  }

  if (canAccessAdmin) {
    portals.push({
      id: "admin",
      label: "Admin",
      description: "Users, health & audit",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z" />
        </svg>
      ),
    });
  }

  return (
    <div className="portal-bar">
      <nav className="portal-switcher" aria-label="Switch portal">
        {portals.map((portal) => {
          const isActive = activeView === portal.id;

          return (
            <button
              key={portal.id}
              type="button"
              className={`portal-tab portal-tab-${portal.id} ${isActive ? "active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectView(portal.id)}
              title={portal.description}
            >
              <span className="portal-tab-icon">{portal.icon}</span>
              <span className="portal-tab-label">{portal.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default PortalSwitcher;
