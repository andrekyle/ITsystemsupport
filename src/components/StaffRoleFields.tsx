import { DELIVERY_ROLES, type DeliveryRole } from "../types";

export function StaffRoleFields({ value, onChange }: {
  value: DeliveryRole[];
  onChange: (roles: DeliveryRole[]) => void;
}) {
  return <fieldset className="assignment-section" style={{ marginTop: 12 }}>
    <legend>Staff roles</legend>
    <div className="assignment-role-options">
      {DELIVERY_ROLES.map(role => <label key={role}>
        <input type="checkbox" checked={value.includes(role)}
          disabled={value.length === 1 && value.includes(role)}
          onChange={event => onChange(event.target.checked ? [...value, role] : value.filter(item => item !== role))} />
        <span>{role}</span>
      </label>)}
    </div>
    <p className="mini-note">One person can hold all three roles with one login. In Staff assignments, the admin chooses their duties for each qualification and cohort.</p>
  </fieldset>;
}
