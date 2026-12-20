# ITSS interface system

Source: UI/UX Pro Max, `enterprise SaaS minimal`, density 8. Verified fit: flat product design and an app shell with grouped navigation, compact metrics, tables, and detail views. The initial education query returned children's styling and was rejected.

User preferences take precedence over generated recommendations: retain ITSS blue/charcoal/white, light neutral surfaces, dark mode, compact typography, borderless utility icons, separate learner/admin sections, and combined sortable cohort headers.

## Product rules

- Use the existing app palette through CSS variables. No pastel palette, gradients, or decorative imagery.
- Use system sans serif fonts for offline support. Navigation 12px/400, table text 13px, supporting text 12px, headings 24–30px/600. Lesson and document reading text retains its established size.
- Space on an 8px grid. Controls have 8px corners; panels 12–16px. Quiet 1px separators; white tables.
- Group existing authorized navigation into Workspace, Learning, Connect, and Management. Preserve role filtering and destinations.
- Use existing SVG icons. Expose accessible names on collapsed navigation and the current page with aria-current.
- Keep controls keyboard reachable, visible focus, reduced-motion support, mobile drawer navigation, and internal table scrolling.
- Metrics and charts use real saved data. Preserve form, course, assessment, and attendance behavior.
- Presentation rules live in src/design-system.css, loaded after existing styles. Screen-only layout rules must not change printed assessment documents.

## Validation

Check learner/admin dashboards, cohort sorting/pagination/collapse, navigation destinations and collapsed labels, light/dark themes, and 375/768/1024/1440px widths. Run the production build. Visually inspect screenshots after automated checks.
