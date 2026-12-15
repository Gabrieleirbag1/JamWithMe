/** A device the account logged in from (same fields as Sadikoi's API). */
export interface Device {
  device_id: string;
  device_name: string;
  ip_address: string;
  last_login: string | null;
  authorized: boolean;
}
