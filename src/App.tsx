import React, { useState, useEffect } from 'react';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc,
  getDocs,
  writeBatch,
  doc, 
  query, 
  where, 
  serverTimestamp,
  getDoc,
  setDoc
} from 'firebase/firestore';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User
} from 'firebase/auth';
import { db, auth } from './firebase';
import { Emergency, Ambulance, UserProfile, EmergencyStatus, Hospital, Severity } from './types';
import { getFastestRoute, findNearbyHospitals, reverseGeocode } from './services/geminiService';
import { TrafficAnalyzer, RouteAnalysis } from "./services/trafficAnalyzer";
import { 
  MapPin, 
  Ambulance as AmbulanceIcon, 
  AlertCircle, 
  Navigation, 
  CheckCircle, 
  LogOut, 
  Plus,
  Clock,
  User as UserIcon,
  Phone,
  Hospital as HospitalIcon,
  Activity,
  ChevronRight,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';

import { 
  APIProvider, 
  Map, 
  useMap, 
  useMapsLibrary, 
  AdvancedMarker, 
  Pin,
  InfoWindow,
  useAdvancedMarkerRef
} from '@vis.gl/react-google-maps';

const provider = new GoogleAuthProvider();

const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_PLATFORM_KEY || '';
const hasValidMapsKey = Boolean(GOOGLE_MAPS_API_KEY) && GOOGLE_MAPS_API_KEY !== 'YOUR_API_KEY';

function RouteDisplay({ origin, destination, analysis, onRouteFound }: { 
  origin: string | google.maps.LatLngLiteral; 
  destination: string | google.maps.LatLngLiteral;
  analysis: RouteAnalysis | null;
  onRouteFound?: (data: { 
    origin: google.maps.LatLngLiteral, 
    destination: google.maps.LatLngLiteral,
    steps?: any[]
  }) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = React.useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!routesLib || !map || !destination) return;
    
    // Clear previous route
    polylinesRef.current.forEach(p => p.setMap(null));
    polylinesRef.current = [];

    // Use a default origin (simulated current location) if not provided
    const start = origin || { lat: 37.42, lng: -122.08 };

    (routesLib as any).Route.computeRoutes({
      origin: start,
      destination,
      travelMode: 'DRIVING',
      routingPreference: 'TRAFFIC_AWARE',
      extraComputations: ['TRAFFIC_ON_POLYLINE'],
      fields: ['path', 'speedPaths', 'viewport', 'legs'],
    }).then(({ routes }: { routes: any[] }) => {
      if (routes?.[0]) {
        const newPolylines = routes[0].createPolylines();
        newPolylines.forEach(p => p.setMap(map));
        polylinesRef.current = newPolylines;
        if (routes[0].viewport) map.fitBounds(routes[0].viewport);

        if (onRouteFound && routes[0].legs?.[0]) {
          const leg = routes[0].legs[0];
          onRouteFound({
            origin: { lat: leg.startLocation.lat(), lng: leg.startLocation.lng() },
            destination: { lat: leg.endLocation.lat(), lng: leg.endLocation.lng() },
            steps: leg.steps
          });
        }
      }
    }).catch(err => console.error("Route calculation error:", err));

    return () => {
      polylinesRef.current.forEach(p => p.setMap(null));
    };
  }, [routesLib, map, origin, destination, analysis, onRouteFound]);

  return null;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'auto' | 'patient' | 'driver'>('auto');

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const userDoc = await getDoc(doc(db, 'users', u.uid));
        if (userDoc.exists()) {
          setProfile(userDoc.data() as UserProfile);
        } else {
          const newProfile: UserProfile = {
            uid: u.uid,
            email: u.email || '',
            role: u.email === 'harshitaverma0526@gmail.com' ? 'admin' : 'ambulance_driver',
            name: u.displayName || 'User'
          };
          await setDoc(doc(db, 'users', u.uid), newProfile);
          setProfile(newProfile);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Data Listeners
  useEffect(() => {
    if (!user) return;

    const qEmergencies = query(collection(db, 'emergencies'), where('status', '!=', 'completed'));
    const unsubEmergencies = onSnapshot(qEmergencies, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Emergency));
      setEmergencies(data.sort((a, b) => b.createdAt?.seconds - a.createdAt?.seconds));
    });

    const qAmbulances = query(collection(db, 'ambulances'));
    const unsubAmbulances = onSnapshot(qAmbulances, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Ambulance));
      setAmbulances(data);
    });

    return () => {
      unsubEmergencies();
      unsubAmbulances();
    };
  }, [user]);

  const login = () => signInWithPopup(auth, provider);
  const logout = () => signOut(auth);

  const [isClearing, setIsClearing] = useState(false);

  const clearAllData = async () => {
    try {
      setIsClearing(true);
      console.log("Starting full data clear...");
      const batch = writeBatch(db);
      
      const emergencyDocs = await getDocs(collection(db, 'emergencies'));
      console.log(`Found ${emergencyDocs.size} emergencies to delete`);
      emergencyDocs.forEach((d) => batch.delete(d.ref));
      
      const ambulanceDocs = await getDocs(collection(db, 'ambulances'));
      console.log(`Found ${ambulanceDocs.size} ambulances to delete`);
      ambulanceDocs.forEach((d) => batch.delete(d.ref));
      
      await batch.commit();
      console.log("Data clear committed successfully");
    } catch (error) {
      console.error("Error clearing data:", error);
    } finally {
      setIsClearing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <AmbulanceIcon className="w-12 h-12 text-emerald-600 animate-bounce" />
          <p className="text-stone-500 font-medium italic">Initializing SwiftLife...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView onLogin={login} />;
  }

  const renderDashboard = () => {
    if (view === 'patient') return <PatientDashboard user={user} />;
    if (view === 'driver') return <DriverDashboard emergencies={emergencies} ambulances={ambulances} user={user} />;
    if (profile?.role === 'admin') return <DispatcherDashboard emergencies={emergencies} ambulances={ambulances} />;
    if (profile?.role === 'ambulance_driver') return <DriverDashboard emergencies={emergencies} ambulances={ambulances} user={user} />;
    return <PatientDashboard user={user} />;
  };

  if (!hasValidMapsKey) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-50 p-6">
        <div className="max-w-md w-full bg-white p-8 rounded-3xl border border-stone-200 shadow-xl text-center">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <HospitalIcon className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-bold mb-4">Maps API Key Required</h2>
          <p className="text-stone-500 mb-8 text-sm leading-relaxed">
            To enable real-time ML route marking and fleet tracking, please add your Google Maps Platform API key.
          </p>
          <div className="space-y-4 text-left bg-stone-50 p-6 rounded-2xl border border-stone-100 mb-8">
            <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">Setup Instructions</p>
            <ol className="text-xs text-stone-600 space-y-3 list-decimal pl-4">
              <li>Get an API key from <a href="https://console.cloud.google.com/google/maps-apis/credentials" target="_blank" className="text-emerald-600 font-bold underline">Google Cloud Console</a>.</li>
              <li>Open <strong>Settings</strong> (⚙️ gear icon, top-right).</li>
              <li>Go to <strong>Secrets</strong>.</li>
              <li>Add <code>GOOGLE_MAPS_PLATFORM_KEY</code> with your key.</li>
            </ol>
          </div>
          <p className="text-[10px] text-stone-400 italic">The app will rebuild automatically once the key is added.</p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} version="weekly">
      <div className="min-h-screen bg-stone-100 text-stone-900 font-sans">
      <header className="bg-white border-b border-stone-200 px-6 py-4 flex justify-between items-center sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="bg-emerald-600 p-2 rounded-lg">
            <AmbulanceIcon className="text-white w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">SwiftLife</h1>
        </div>
        <div className="flex items-center gap-4">
          <select 
            className="bg-stone-100 border-none text-xs font-bold rounded-lg px-3 py-1 outline-none"
            value={view}
            onChange={(e) => setView(e.target.value as any)}
          >
            <option value="auto">Auto (Role Based)</option>
            <option value="patient">Patient Mode</option>
            <option value="driver">Driver Mode</option>
          </select>
          <div className="text-right hidden sm:block">
            <p className="text-sm font-semibold">{profile?.name}</p>
            <p className="text-xs text-stone-500 capitalize">{profile?.role?.replace('_', ' ')}</p>
          </div>
          {profile?.role === 'admin' && (
            <button 
              onClick={clearAllData}
              disabled={isClearing}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg border uppercase tracking-widest transition-colors ${
                isClearing ? 'bg-stone-50 text-stone-400 border-stone-200' : 'text-red-600 hover:bg-red-50 border-red-200'
              }`}
            >
              {isClearing ? 'Clearing...' : 'Clear Data'}
            </button>
          )}
          <button 
            onClick={logout}
            className="p-2 hover:bg-stone-100 rounded-full transition-colors text-stone-500"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {renderDashboard()}
      </main>
    </div>
    </APIProvider>
  );
}

function LoginView({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="min-h-screen bg-stone-100 flex items-center justify-center p-6">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white p-12 rounded-3xl shadow-xl max-w-md w-full text-center border border-stone-200"
      >
        <div className="bg-emerald-100 w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-8">
          <AmbulanceIcon className="text-emerald-600 w-10 h-10" />
        </div>
        <h2 className="text-3xl font-bold mb-4 tracking-tight">SwiftLife</h2>
        <p className="text-stone-500 mb-10 leading-relaxed">
          Emergency response coordination platform. Real-time dispatching and AI-optimized routing.
        </p>
        <button 
          onClick={onLogin}
          className="w-full bg-stone-900 text-white py-4 rounded-2xl font-semibold hover:bg-stone-800 transition-all flex items-center justify-center gap-3 shadow-lg"
        >
          <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="Google" />
          Sign in with Google
        </button>
      </motion.div>
    </div>
  );
}

function PatientDashboard({ user }: { user: User }) {
  const [location, setLocation] = useState<{lat: number, lng: number} | null>(null);
  const [locationName, setLocationName] = useState<string>('Detecting location...');
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
  const [severity, setSeverity] = useState<Severity>('medium');
  const [description, setDescription] = useState('');
  const [loadingHospitals, setLoadingHospitals] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [activeRequest, setActiveRequest] = useState<Emergency | null>(null);
  const [assignedAmbulance, setAssignedAmbulance] = useState<Ambulance | null>(null);

  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLocation(loc);
        const name = await reverseGeocode(loc.lat, loc.lng);
        setLocationName(name);
        fetchHospitals(loc.lat, loc.lng);
      },
      (err) => {
        console.error("Geolocation error:", err);
        setLocationName("Location access denied");
      }
    );
  }, []);

  // Listen for the user's active emergency and assigned ambulance
  useEffect(() => {
    const q = query(collection(db, 'emergencies'), where('patientUid', '==', user.uid), where('status', '!=', 'completed'));
    const unsub = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const emergency = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Emergency;
        setActiveRequest(emergency);
        setRequestSent(true);

        if (emergency.ambulanceId) {
          const unsubAmb = onSnapshot(doc(db, 'ambulances', emergency.ambulanceId), (ambDoc) => {
            if (ambDoc.exists()) {
              setAssignedAmbulance({ id: ambDoc.id, ...ambDoc.data() } as Ambulance);
            }
          });
          return () => unsubAmb();
        }
      } else {
        setActiveRequest(null);
        setRequestSent(false);
        setAssignedAmbulance(null);
      }
    });
    return unsub;
  }, [user]);

  const fetchHospitals = async (lat: number, lng: number) => {
    setLoadingHospitals(true);
    const data = await findNearbyHospitals(lat, lng);
    setHospitals(data);
    setLoadingHospitals(false);
  };

  const sendRequest = async () => {
    if (!selectedHospital || !location) return;
    await addDoc(collection(db, 'emergencies'), {
      location: locationName,
      patientLocation: location,
      severity,
      description,
      hospitalName: selectedHospital.name,
      status: 'pending',
      createdAt: serverTimestamp(),
      patientUid: user.uid,
      patientName: user.displayName
    });
  };

  // Track and update patient location in real-time
  useEffect(() => {
    if (!activeRequest?.id) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        updateDoc(doc(db, 'emergencies', activeRequest.id), {
          patientLocation: loc
        }).catch(err => console.error("Error updating patient location:", err));
      },
      (err) => console.error("Patient geolocation watch error:", err),
      { enableHighAccuracy: true }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeRequest?.id]);

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="bg-white p-8 rounded-3xl border border-stone-200 shadow-sm">
        <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
          <Activity className="text-red-500" />
          Emergency Assistance
        </h2>

        {!requestSent ? (
          <div className="space-y-6">
            <div>
              <label className="block text-xs font-bold text-stone-400 uppercase mb-2">1. Your Location</label>
              <div className="space-y-2">
                <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 flex items-center gap-3">
                  <MapPin className="text-emerald-600 w-5 h-5" />
                  <input 
                    className="bg-transparent border-none text-sm font-medium w-full focus:outline-none"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="Enter or confirm your location"
                  />
                </div>
                <p className="text-[10px] text-stone-400 italic px-2">
                  Location detected automatically. You can edit it if needed.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-400 uppercase mb-2">2. Severity Condition</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['low', 'medium', 'high', 'critical'] as Severity[]).map(s => (
                  <button 
                    key={s}
                    onClick={() => setSeverity(s)}
                    className={`py-2 rounded-xl text-xs font-bold capitalize border transition-all ${
                      severity === s ? 'bg-red-600 text-white border-red-600' : 'bg-white text-stone-600 border-stone-200 hover:border-red-200'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-400 uppercase mb-2">3. Select Nearest Hospital</label>
              {loadingHospitals ? (
                <div className="animate-pulse h-12 bg-stone-100 rounded-2xl"></div>
              ) : (
                <div className="space-y-2">
                  {hospitals.map(h => (
                    <button 
                      key={h.name}
                      onClick={() => setSelectedHospital(h)}
                      className={`w-full text-left p-4 rounded-2xl border transition-all flex justify-between items-center ${
                        selectedHospital?.name === h.name ? 'border-emerald-500 bg-emerald-50' : 'border-stone-200 hover:border-emerald-200'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-sm">{h.name}</p>
                        <p className="text-xs text-stone-500">{h.address}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-stone-400" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedHospital && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-red-50 p-6 rounded-2xl border border-red-100 text-center"
              >
                <p className="text-red-800 font-bold mb-2">Call Hospital Emergency Line</p>
                <a 
                  href={`tel:${selectedHospital.phone}`}
                  className="inline-flex items-center gap-3 text-2xl font-black text-red-600 hover:scale-105 transition-transform"
                >
                  <Phone className="w-6 h-6" />
                  {selectedHospital.phone}
                </a>
                <p className="text-xs text-red-700/60 mt-4 italic">
                  Call the number above. The hospital will manually dispatch an ambulance to your location.
                </p>
              </motion.div>
            )}

            <textarea 
              placeholder="Describe the emergency (e.g., chest pain, accident details)"
              className="w-full bg-stone-50 border border-stone-200 p-4 rounded-2xl focus:outline-none focus:ring-2 focus:ring-red-500 h-32"
              value={description}
              onChange={e => setDescription(e.target.value)}
            />

            <button 
              onClick={sendRequest}
              disabled={!selectedHospital || !location}
              className="w-full bg-stone-900 text-white py-4 rounded-2xl font-bold shadow-lg hover:bg-stone-800 transition-all disabled:opacity-50"
            >
              Log Emergency Request
            </button>
          </div>
        ) : (
          <div className="text-center py-6">
            <div className="bg-emerald-100 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="text-emerald-600 w-10 h-10" />
            </div>
            <h3 className="text-2xl font-bold mb-2">Request Logged</h3>
            <p className="text-stone-500 mb-8">
              Your emergency request has been logged.
            </p>

            {activeRequest?.ambulanceId ? (
              <div className="space-y-6">
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-emerald-50 p-6 rounded-3xl border border-emerald-100 text-left"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="bg-emerald-600 p-2 rounded-lg">
                      <AmbulanceIcon className="text-white w-5 h-5" />
                    </div>
                    <h4 className="font-bold text-emerald-900">Ambulance Dispatched</h4>
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-emerald-700 font-medium">Driver Name</span>
                      <span className="font-bold text-emerald-900">{activeRequest.driverName}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-emerald-700 font-medium">Contact Number</span>
                      <a href={`tel:${activeRequest.driverPhone}`} className="font-bold text-emerald-900 flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {activeRequest.driverPhone}
                      </a>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-emerald-700 font-medium">Status</span>
                      <span className="bg-emerald-200 text-emerald-800 px-2 py-0.5 rounded text-[10px] font-bold uppercase">
                        {activeRequest.status}
                      </span>
                    </div>
                  </div>
                </motion.div>

                {/* Live Tracking Map for Patient */}
                <div className="h-[300px] rounded-3xl border border-stone-200 overflow-hidden relative shadow-inner">
                  <Map
                    defaultCenter={location || { lat: 37.42, lng: -122.08 }}
                    defaultZoom={15}
                    mapId="PATIENT_TRACKING_MAP"
                    {...({ internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'] } as any)}
                    style={{ width: '100%', height: '100%' }}
                    gestureHandling={'greedy'}
                    disableDefaultUI={true}
                  >
                    {location && (
                      <AdvancedMarker position={location}>
                        <div className="bg-red-500 p-2 rounded-full shadow-lg border-2 border-white">
                          <UserIcon className="w-4 h-4 text-white" />
                        </div>
                      </AdvancedMarker>
                    )}

                    {assignedAmbulance?.currentLocation && (
                      <AdvancedMarker position={assignedAmbulance.currentLocation}>
                        <div className="bg-emerald-600 p-2 rounded-full shadow-lg border-2 border-white animate-bounce">
                          <AmbulanceIcon className="w-4 h-4 text-white" />
                        </div>
                      </AdvancedMarker>
                    )}
                  </Map>
                  <div className="absolute bottom-4 left-4 bg-white/90 backdrop-blur px-3 py-1.5 rounded-full shadow-lg border border-stone-200">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                      <span className="text-[10px] font-bold text-stone-600 uppercase tracking-tight">Live Tracking</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-stone-50 p-6 rounded-3xl border border-stone-200">
                <p className="text-stone-500 italic text-sm">Waiting for ambulance assignment...</p>
              </div>
            )}
            
            <div className="flex flex-col gap-4 mt-8">
              <button 
                onClick={() => setRequestSent(false)}
                className="text-stone-400 text-sm hover:underline"
              >
                Back to form
              </button>
              <button 
                onClick={async () => {
                  if (activeRequest) {
                    try {
                      console.log("Forcefully deleting emergency request:", activeRequest.id);
                      await deleteDoc(doc(db, 'emergencies', activeRequest.id));
                      setRequestSent(false);
                      setActiveRequest(null);
                      console.log("Request deleted successfully");
                    } catch (error) {
                      console.error("Error deleting request:", error);
                    }
                  }
                }}
                className="text-red-500 text-xs font-bold uppercase tracking-wider hover:underline"
              >
                Force Cancel & Clear Request
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DispatcherDashboard({ emergencies, ambulances }: { emergencies: Emergency[], ambulances: Ambulance[] }) {
  const [isAdding, setIsAdding] = useState(false);
  const [newEmergency, setNewEmergency] = useState({ location: '', description: '', patientName: '', severity: 'medium' as Severity });
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignmentDetails, setAssignmentDetails] = useState({ driverName: '', driverPhone: '', ambulanceId: '' });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, 'emergencies'), {
      ...newEmergency,
      status: 'pending',
      createdAt: serverTimestamp()
    });
    setIsAdding(false);
    setNewEmergency({ location: '', description: '', patientName: '', severity: 'medium' });
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningId) return;
    
    await updateDoc(doc(db, 'emergencies', assigningId), {
      ambulanceId: assignmentDetails.ambulanceId,
      driverName: assignmentDetails.driverName,
      driverPhone: assignmentDetails.driverPhone,
      status: 'dispatched'
    });
    
    await updateDoc(doc(db, 'ambulances', assignmentDetails.ambulanceId), {
      status: 'busy'
    });
    
    setAssigningId(null);
    setAssignmentDetails({ driverName: '', driverPhone: '', ambulanceId: '' });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      <div className="lg:col-span-2 space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <AlertCircle className="text-red-500" />
            Active Emergencies
          </h2>
          <button 
            onClick={() => setIsAdding(true)}
            className="bg-emerald-600 text-white px-4 py-2 rounded-xl font-medium flex items-center gap-2 hover:bg-emerald-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Report Accident
          </button>
        </div>

        <AnimatePresence>
          {isAdding && (
            <motion.form 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              onSubmit={handleCreate}
              className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-4 overflow-hidden"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input 
                  placeholder="Accident Location"
                  className="bg-stone-50 border border-stone-200 p-3 rounded-xl focus:outline-none"
                  value={newEmergency.location}
                  onChange={e => setNewEmergency({...newEmergency, location: e.target.value})}
                  required
                />
                <select 
                  className="bg-stone-50 border border-stone-200 p-3 rounded-xl focus:outline-none"
                  value={newEmergency.severity}
                  onChange={e => setNewEmergency({...newEmergency, severity: e.target.value as Severity})}
                >
                  <option value="low">Low Severity</option>
                  <option value="medium">Medium Severity</option>
                  <option value="high">High Severity</option>
                  <option value="critical">Critical Severity</option>
                </select>
              </div>
              <textarea 
                placeholder="Incident Description"
                className="w-full bg-stone-50 border border-stone-200 p-3 rounded-xl h-24"
                value={newEmergency.description}
                onChange={e => setNewEmergency({...newEmergency, description: e.target.value})}
              />
              <div className="flex gap-3 justify-end">
                <button type="button" onClick={() => setIsAdding(false)} className="px-4 py-2 text-stone-500">Cancel</button>
                <button type="submit" className="bg-stone-900 text-white px-6 py-2 rounded-xl font-medium">Dispatch</button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="space-y-4">
          {emergencies.map(emergency => (
            <div key={emergency.id} className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
              <div className="flex justify-between items-start mb-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`px-2 py-1 rounded-md text-[10px] uppercase font-bold tracking-wider ${
                      emergency.severity === 'critical' ? 'bg-red-600 text-white' :
                      emergency.severity === 'high' ? 'bg-orange-100 text-orange-700' : 'bg-stone-100 text-stone-600'
                    }`}>
                      {emergency.severity}
                    </span>
                    <span className={`px-2 py-1 rounded-md text-[10px] uppercase font-bold tracking-wider ${
                      emergency.status === 'pending' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                    }`}>
                      {emergency.status}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold">{emergency.location}</h3>
                  <p className="text-stone-500 text-sm mt-1">{emergency.description}</p>
                  {emergency.hospitalName && (
                    <p className="text-xs text-emerald-600 font-bold mt-2 flex items-center gap-1">
                      <HospitalIcon className="w-3 h-3" />
                      Requested Hospital: {emergency.hospitalName}
                    </p>
                  )}
                </div>
                {emergency.status === 'pending' && (
                  <button 
                    onClick={() => setAssigningId(emergency.id)}
                    className="bg-stone-900 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-stone-800 transition-colors"
                  >
                    Assign Ambulance
                  </button>
                )}
              </div>

              <AnimatePresence>
                {assigningId === emergency.id && (
                  <motion.form 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    onSubmit={handleAssign}
                    className="mt-4 pt-4 border-t border-stone-100 space-y-4 overflow-hidden"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <input 
                        placeholder="Driver Name"
                        className="bg-stone-50 border border-stone-200 p-3 rounded-xl text-sm focus:outline-none"
                        value={assignmentDetails.driverName}
                        onChange={e => setAssignmentDetails({...assignmentDetails, driverName: e.target.value})}
                        required
                      />
                      <input 
                        placeholder="Driver Phone Number"
                        className="bg-stone-50 border border-stone-200 p-3 rounded-xl text-sm focus:outline-none"
                        value={assignmentDetails.driverPhone}
                        onChange={e => setAssignmentDetails({...assignmentDetails, driverPhone: e.target.value})}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] font-bold text-stone-400 uppercase">Select Available Unit</p>
                      <div className="flex flex-wrap gap-2">
                        {ambulances.filter(a => a.status === 'available').map(a => (
                          <button 
                            key={a.id}
                            type="button"
                            onClick={() => setAssignmentDetails({...assignmentDetails, ambulanceId: a.id})}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              assignmentDetails.ambulanceId === a.id ? 'bg-emerald-600 text-white shadow-md' : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
                            }`}
                          >
                            Unit {a.id.slice(0, 4)}
                          </button>
                        ))}
                        {ambulances.filter(a => a.status === 'available').length === 0 && (
                          <p className="text-xs text-red-500 italic">No units available</p>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-3 justify-end">
                      <button type="button" onClick={() => setAssigningId(null)} className="px-4 py-2 text-stone-400 text-xs font-bold">Cancel</button>
                      <button 
                        type="submit" 
                        disabled={!assignmentDetails.ambulanceId || !assignmentDetails.driverName.trim() || !assignmentDetails.driverPhone.trim()}
                        className="bg-emerald-600 text-white px-6 py-2 rounded-xl text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Confirm Assignment
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <AmbulanceIcon className="text-emerald-600" />
            Fleet Status
          </h2>
          <div className="flex items-center gap-2">
            {/* Fleet Status Header */}
          </div>
        </div>
        <div className="space-y-4">
          {ambulances.map(a => (
            <div key={a.id} className="bg-white p-4 rounded-2xl border border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${a.status === 'available' ? 'bg-emerald-100 text-emerald-600' : 'bg-stone-100 text-stone-400'}`}>
                  <AmbulanceIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm">Unit {a.id.slice(0, 6)}</p>
                  <p className="text-xs text-stone-500 capitalize">{a.status}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DriverDashboard({ emergencies, ambulances, user }: { emergencies: Emergency[], ambulances: Ambulance[], user: User }) {
  const [selectedUnitId, setSelectedUnitId] = useState<string>(user.uid);
  const [myAmbulance, setMyAmbulance] = useState<Ambulance | null>(null);
  const [analysis, setAnalysis] = useState<RouteAnalysis | null>(null);
  const [isRouting, setIsRouting] = useState(false);
  const [manualAddress, setManualAddress] = useState('');

  const [routePoints, setRoutePoints] = useState<{ origin: google.maps.LatLngLiteral, destination: google.maps.LatLngLiteral } | null>(null);
  const [navigationSteps, setNavigationSteps] = useState<any[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  // Track and update driver location
  useEffect(() => {
    if (!selectedUnitId || !myAmbulance) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        updateDoc(doc(db, 'ambulances', selectedUnitId), {
          currentLocation: loc,
          lastUpdated: serverTimestamp()
        }).catch(err => console.error("Error updating location:", err));
      },
      (err) => console.error("Geolocation watch error:", err),
      { enableHighAccuracy: true }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [selectedUnitId]);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'ambulances', selectedUnitId), (snapshot) => {
      if (snapshot.exists()) {
        setMyAmbulance({ id: snapshot.id, ...snapshot.data() } as Ambulance);
      } else if (selectedUnitId === user.uid) {
        setDoc(doc(db, 'ambulances', user.uid), {
          driverId: user.uid,
          status: 'available',
          lastUpdated: serverTimestamp()
        });
      }
    });
    return unsub;
  }, [selectedUnitId, user.uid]);

  const activeEmergency = emergencies.find(e => e.ambulanceId === selectedUnitId && e.status !== 'completed');

  const updateStatus = async (status: EmergencyStatus) => {
    if (!activeEmergency) return;
    await updateDoc(doc(db, 'emergencies', activeEmergency.id), { status });
    if (status === 'completed') {
      await updateDoc(doc(db, 'ambulances', selectedUnitId), { status: 'available' });
      setAnalysis(null);
      setManualAddress('');
    }
  };

  const getRoute = async () => {
    const target = manualAddress || activeEmergency?.location;
    if (!target) return;
    setIsRouting(true);
    const result = await TrafficAnalyzer.analyzeOptimalRoute("Current Location", target, activeEmergency?.severity || 'medium');
    setAnalysis(result);
    setIsRouting(false);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      {/* Fleet Selector Dropdown */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <AmbulanceIcon className="w-5 h-5 text-stone-400" />
          <span className="text-xs font-bold uppercase tracking-widest text-stone-500">Select Fleet Unit</span>
        </div>
        <div className="flex items-center gap-4">
          {activeEmergency && (
            <div className="flex items-center gap-2 px-3 py-1 bg-red-50 border border-red-100 rounded-full">
              <div className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse" />
              <span className="text-[10px] font-black text-red-700 uppercase tracking-tighter">Working Now</span>
            </div>
          )}
          <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-emerald-50 border border-emerald-100 rounded-full">
            <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-[10px] font-black text-emerald-700 uppercase tracking-tighter">ML Engine Active</span>
          </div>
          <select 
            className="bg-stone-50 border border-stone-200 rounded-xl px-4 py-2 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 min-w-[200px]"
            value={selectedUnitId}
            onChange={(e) => setSelectedUnitId(e.target.value)}
          >
          {ambulances.map(amb => (
            <option key={amb.id} value={amb.id}>
              {amb.id.slice(0, 6).toUpperCase()} — {amb.status === 'available' ? '🟢 Available' : '🔴 Busy'}
            </option>
          ))}
          {!ambulances.find(a => a.id === user.uid) && (
            <option value={user.uid}>
              MY UNIT ({user.uid.slice(0, 6).toUpperCase()}) — 🟢 Available
            </option>
          )}
        </select>
      </div>
    </div>

    <div className="bg-white p-8 rounded-3xl border border-stone-200 shadow-sm text-center">
        <div className={`w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-6 ${
          myAmbulance?.status === 'available' ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-600'
        }`}>
          <AmbulanceIcon className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-bold mb-2">Unit {selectedUnitId.slice(0, 6).toUpperCase()}</h2>
        <p className="text-stone-500 capitalize mb-6">Status: <span className="font-bold">{myAmbulance?.status}</span></p>
        
        <div className="flex gap-4 justify-center">
          <button 
            onClick={() => updateDoc(doc(db, 'ambulances', selectedUnitId), { status: 'available' })}
            className={`px-6 py-2 rounded-xl font-bold transition-all ${myAmbulance?.status === 'available' ? 'bg-emerald-600 text-white shadow-lg' : 'bg-stone-100 text-stone-500'}`}
          >
            Available
          </button>
          <button 
            onClick={() => updateDoc(doc(db, 'ambulances', selectedUnitId), { status: 'busy' })}
            className={`px-6 py-2 rounded-xl font-bold transition-all ${myAmbulance?.status === 'busy' ? 'bg-red-600 text-white shadow-lg' : 'bg-stone-100 text-stone-500'}`}
          >
            Busy
          </button>
        </div>
      </div>

      {activeEmergency ? (
        <div className="space-y-8">
          {/* Real-time ML Map View */}
          <div className="bg-white p-2 rounded-3xl border border-stone-200 shadow-sm overflow-hidden h-[400px] relative">
            <Map
              defaultCenter={{ lat: 37.42, lng: -122.08 }}
              defaultZoom={13}
              mapId="DEMO_MAP_ID"
              {...({ internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'] } as any)}
              style={{ width: '100%', height: '100%' }}
              gestureHandling={'greedy'}
              disableDefaultUI={true}
            >
              <RouteDisplay 
                origin="" 
                destination={manualAddress || activeEmergency.location} 
                analysis={analysis} 
                onRouteFound={(data) => {
                  setRoutePoints({ origin: data.origin, destination: data.destination });
                  if (data.steps) {
                    setNavigationSteps(data.steps);
                    setCurrentStepIndex(0);
                  }
                }}
              />
              
              {routePoints && (
                <>
                  {/* Origin Marker (Ambulance) */}
                  <AdvancedMarker position={routePoints.origin}>
                    <div className="bg-emerald-600 p-2 rounded-full shadow-lg border-2 border-white">
                      <AmbulanceIcon className="w-4 h-4 text-white" />
                    </div>
                  </AdvancedMarker>

                  {/* Destination Marker (Hospital or Address) */}
                  <AdvancedMarker position={routePoints.destination}>
                    <Pin background="#EA4335" glyphColor="#fff" />
                  </AdvancedMarker>
                </>
              )}

              {/* Real-time Patient Location Marker */}
              {activeEmergency?.patientLocation && (
                <AdvancedMarker position={activeEmergency.patientLocation}>
                  <div className="bg-red-500 p-2 rounded-full shadow-lg border-2 border-white animate-pulse">
                    <UserIcon className="w-4 h-4 text-white" />
                  </div>
                </AdvancedMarker>
              )}
            </Map>
            
            <div className="absolute top-4 left-4 right-4 flex justify-between items-start pointer-events-none">
              <div className="bg-stone-900/90 backdrop-blur-md text-white px-4 py-2 rounded-xl shadow-xl border border-white/10 pointer-events-auto">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                  <span className="text-[10px] font-black uppercase tracking-tighter">Live ML Routing</span>
                </div>
              </div>

              <div className="flex flex-col gap-2 items-end">
                {/* Map Legend */}
                <div className="bg-white/90 backdrop-blur-md p-2 rounded-xl shadow-lg border border-stone-200 pointer-events-auto flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-emerald-600 rounded-full" />
                    <span className="text-[8px] font-bold text-stone-600 uppercase">Ambulance</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-red-500 rounded-full" />
                    <span className="text-[8px] font-bold text-stone-600 uppercase">Patient</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-[#EA4335] rounded-full" />
                    <span className="text-[8px] font-bold text-stone-600 uppercase">Target</span>
                  </div>
                </div>

                {navigationSteps.length > 0 && (
                  <div className="bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-2xl border border-stone-200 pointer-events-auto max-w-[240px]">
                  <div className="flex items-start gap-3">
                    <div className="bg-emerald-600 p-2 rounded-lg shrink-0">
                      <Navigation className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1">Next Instruction</p>
                      <div 
                        className="text-xs font-bold text-stone-900 leading-tight"
                        dangerouslySetInnerHTML={{ __html: navigationSteps[currentStepIndex]?.navigationInstruction?.instructions || 'Follow the route' }}
                      />
                      {navigationSteps[currentStepIndex]?.distanceMeters && (
                        <p className="text-[10px] text-emerald-600 font-bold mt-1">
                          In {Math.round(navigationSteps[currentStepIndex].distanceMeters)}m
                        </p>
                      )}
                    </div>
                  </div>
                  
                  <div className="mt-3 flex gap-1">
                    <button 
                      onClick={() => setCurrentStepIndex(prev => Math.max(0, prev - 1))}
                      disabled={currentStepIndex === 0}
                      className="flex-1 py-1.5 bg-stone-100 hover:bg-stone-200 disabled:opacity-30 rounded-lg text-[10px] font-bold transition-colors"
                    >
                      Prev
                    </button>
                    <button 
                      onClick={() => setCurrentStepIndex(prev => Math.min(navigationSteps.length - 1, prev + 1))}
                      disabled={currentStepIndex === navigationSteps.length - 1}
                      className="flex-1 py-1.5 bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-30 rounded-lg text-[10px] font-bold transition-colors"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>

          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-stone-900 text-white p-8 rounded-3xl shadow-2xl relative overflow-hidden"
          >
          <div className="relative z-10">
            <div className="flex items-center gap-2 mb-6">
              <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest animate-pulse ${
                activeEmergency.severity === 'critical' ? 'bg-red-600' : 'bg-orange-500'
              }`}>
                {activeEmergency.severity} Emergency
              </span>
            </div>
            
            <a 
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(manualAddress || activeEmergency.location)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group block"
            >
              <h3 className="text-3xl font-bold mb-2 group-hover:text-emerald-400 transition-colors flex items-center gap-2">
                {activeEmergency.location}
                <ExternalLink className="w-5 h-5 opacity-0 group-hover:opacity-100 transition-opacity" />
              </h3>
            </a>
            <p className="text-stone-400 mb-8">{activeEmergency.description}</p>

            <div className="flex gap-4 mb-8">
              <a 
                href={analysis?.mapsUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(manualAddress || activeEmergency.location)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex-1 py-4 rounded-2xl font-bold flex items-center justify-center gap-2 transition-all ${
                  analysis?.mapsUrl ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40' : 'bg-white text-stone-900 hover:bg-stone-100'
                }`}
              >
                <ExternalLink className="w-5 h-5" />
                {analysis?.mapsUrl ? 'Open ML Optimized Path' : 'Open in Maps'}
              </a>
            </div>

            <div className="bg-white/5 p-4 rounded-2xl border border-white/10 mb-8">
              <label className="block text-[10px] font-bold text-stone-400 uppercase mb-2">Manual Address Entry (From Hospital)</label>
              <input 
                placeholder="Enter exact address provided by hospital"
                className="w-full bg-transparent border-b border-white/20 py-2 text-white focus:outline-none focus:border-emerald-500"
                value={manualAddress}
                onChange={e => setManualAddress(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 mb-8">
              <button 
                onClick={() => updateStatus('en-route')}
                className={`flex flex-col items-center gap-3 p-6 rounded-2xl transition-all ${
                  activeEmergency.status === 'en-route' ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                <Navigation className="w-6 h-6" />
                <span className="text-xs font-bold uppercase">En Route</span>
              </button>
              <button 
                onClick={() => updateStatus('arrived')}
                className={`flex flex-col items-center gap-3 p-6 rounded-2xl transition-all ${
                  activeEmergency.status === 'arrived' ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                <MapPin className="w-6 h-6" />
                <span className="text-xs font-bold uppercase">Arrived</span>
              </button>
              <button 
                onClick={() => updateStatus('completed')}
                className="flex flex-col items-center gap-3 p-6 rounded-2xl bg-white/10 hover:bg-emerald-600 hover:text-white transition-all col-span-2"
              >
                <CheckCircle className="w-6 h-6" />
                <span className="text-xs font-bold uppercase">Mark as Completed</span>
              </button>
            </div>

            <button 
              onClick={getRoute}
              disabled={isRouting}
              className="w-full bg-emerald-600 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-emerald-500 transition-all shadow-lg shadow-emerald-900/20 mb-4"
            >
              {isRouting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Analyzing Traffic Patterns...
                </>
              ) : (
                <>
                  <Activity className="w-5 h-5" />
                  Analyze & Get ML Optimized Route
                </>
              )}
            </button>

            {analysis && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white/5 p-6 rounded-2xl border border-white/10 space-y-6"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-widest">
                    <Activity className="w-4 h-4" />
                    ML Traffic Analysis
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-stone-400 uppercase font-bold">Congestion Index</span>
                    <div className="w-12 h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-1000 ${
                          analysis.trafficScore > 70 ? 'bg-red-500' : analysis.trafficScore > 40 ? 'bg-orange-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${analysis.trafficScore}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <h4 className="text-emerald-400 font-bold text-sm mb-1">{analysis.selectedRouteName}</h4>
                    <p className="text-stone-300 text-xs leading-relaxed">{analysis.reasoning}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-4 py-4 border-y border-white/10">
                    <div>
                      <p className="text-[10px] text-stone-500 uppercase font-bold mb-1">Est. Travel Time</p>
                      <p className="text-lg font-bold text-white">{analysis.estimatedTimeMinutes} mins</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-stone-500 uppercase font-bold mb-1">Historical Delta</p>
                      <p className="text-xs text-stone-300">{analysis.historicalComparison}</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] text-stone-500 uppercase font-bold mb-3">Tactical Route Advice</p>
                    <ul className="space-y-2">
                      {analysis.tacticalAdvice.map((step, i) => (
                        <li key={i} className="flex items-start gap-3 text-xs text-stone-300">
                          <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          {step}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </motion.div>
      </div>
      ) : (
        <div className="bg-white p-12 rounded-3xl border border-stone-200 text-center border-dashed">
          <Clock className="w-12 h-12 text-stone-300 mx-auto mb-4" />
          <p className="text-stone-400 font-medium">Waiting for emergency dispatch...</p>
        </div>
      )}
    </div>
  );
}
