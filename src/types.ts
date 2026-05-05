export type EmergencyStatus = 'pending' | 'dispatched' | 'en-route' | 'arrived' | 'completed';
export type AmbulanceStatus = 'available' | 'busy' | 'offline';
export type Severity = 'low' | 'medium' | 'high' | 'critical';

export interface Location {
  lat: number;
  lng: number;
}

export interface Hospital {
  name: string;
  address: string;
  phone: string;
  distance?: string;
}

export interface Emergency {
  id: string;
  location: string;
  status: EmergencyStatus;
  severity: Severity;
  ambulanceId?: string;
  driverName?: string;
  driverPhone?: string;
  createdAt: any;
  description?: string;
  patientName?: string;
  hospitalName?: string;
  patientUid?: string;
  patientLocation?: Location;
}

export interface Ambulance {
  id: string;
  driverId: string;
  status: AmbulanceStatus;
  currentLocation?: Location;
  lastUpdated?: any;
}

export interface UserProfile {
  uid: string;
  email: string;
  role: 'admin' | 'ambulance_driver';
  name?: string;
}
