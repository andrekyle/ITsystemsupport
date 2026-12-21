import { DELIVERY_ROLES, type DeliveryRole } from "../types";

export function StaffRoleFields({ value, onChange, allowEmpty = false }: {
  value: DeliveryRole[];
  onChange: (roles: DeliveryRole[]) => void;
  allowEmpty?: boolean;
}) {
  return <fieldset className="assignment-section" style={{ marginTop: 12 }}>
    <legend>Staff roles</legend>
    <div className="assignment-role-options">
      {DELIVERY_ROLES.map(role => <label key={role}>
        <input type="checkbox" checked={value.includes(role)}
          disabled={!allowEmpty && value.length === 1 && value.includes(role)}
          onChange={event => onChange(event.target.checked ? [...value, role] : value.filter(item => item !== role))} />
        <span>{role}</span>
      </label>)}
    </div>
    <p className="mini-note">{allowEmpty ? 'Admin access is separate. Select any delivery roles, or leave all off for administration only. ' : 'One person can hold all three roles with one login. '}Assign their duties for each qualification and cohort in Staff assignments.</p>
  </fieldset>;
}
