# 🚑 SwiftLife: AI-Powered Emergency Response System

**SwiftLife** is a high-performance, full-stack emergency medical response platform designed to bridge the gap between patients, dispatchers, and ambulance crews. By leveraging **Gemini 2.5 Flash** and the **Google Maps Routes API**, SwiftLife transforms traditional dispatching into an intelligent, data-driven operation.

---

## 📖 About the Project

In critical medical emergencies, every second counts. Traditional emergency response systems often suffer from communication gaps, lack of real-time visibility, and inefficient routing due to unpredictable traffic. 

**SwiftLife** was built to solve these challenges by creating a unified, AI-driven ecosystem. Our mission is to reduce ambulance response times and provide patients with peace of mind through transparency. By integrating advanced AI for traffic prediction and real-time synchronization, SwiftLife ensures that help arrives as fast as humanly—and technologically—possible.

> [!NOTE]
> **Current Status & Demo Limitations**: While the core architecture is fully implemented, certain advanced features (like ML-optimized routing and live traffic polylines) require an active Google Cloud Billing account to function. In the current demo environment, these features may be restricted due to API limitations, but the codebase is fully prepared for production deployment with a linked billing account.

---

## 🌟 What’s Happening in the App

SwiftLife operates as a multi-role ecosystem with three distinct interfaces:

### 1. Patient Interface (The Lifeline)
*   **One-Tap Assistance**: Patients can instantly log emergencies with automated location detection.
*   **Hospital Discovery**: Uses the Google Places API to find and contact the nearest medical facilities.
*   **Live Visual Reassurance**: Once an ambulance is assigned, patients can watch it move toward them in real-time on a live tracking map.

### 2. Driver Interface (The Tactical View)
*   **ML-Optimized Routing**: Instead of standard GPS, drivers use a **Predictive Traffic ML Engine**. This engine synthesizes 7 days of historical traffic data with real-time conditions to find the absolute fastest path.
*   **Turn-by-Turn Guidance**: Integrated navigation instructions directly on the map overlay.
*   **Live Broadcasting**: Drivers broadcast their high-accuracy coordinates every few seconds, ensuring the entire network stays synchronized.

### 3. Dispatcher Interface (The Command Center)
*   **Fleet Management**: Real-time visibility into the status (Available/Busy) and location of every ambulance in the fleet.
*   **Smart Assignment**: Dispatchers can view incoming requests and manually assign the most appropriate unit based on severity and proximity.

---

## 🚀 Key Technical Features
*   **AI Traffic Analysis**: Powered by **Gemini 2.5 Flash** with Google Maps grounding for intelligent route reasoning.
*   **Real-Time Sync**: Built on **Firebase Firestore** for sub-second data propagation across all users.
*   **Advanced Mapping**: Utilizes the **Google Maps JavaScript SDK** and **Routes API (New)** for traffic-aware polylines and navigation.

---

## 🛠️ Future Enhancements (The Roadmap)
*   **IoT Vitals Integration**: Real-time streaming of patient heart rate and oxygen levels from the ambulance to the receiving hospital.
*   **Hospital Bed Management**: A fourth dashboard for hospitals to update ER capacity and bed availability in real-time.
*   **AI-Automated Dispatch**: Implementing an autonomous dispatching logic that assigns the closest available unit without human intervention.
*   **Voice-to-Emergency**: Integration with Gemini Multimodal Live to allow patients to report emergencies via voice during high-stress situations.

---

## 💳 Cloud Billing & API Restrictions

To experience the full tactical capabilities of SwiftLife, it is critical to understand the following billing requirements and restrictions imposed by Google Cloud and Firebase.

### 1. Google Maps Platform (Routes API & Maps SDK)
*   **Billing Account Requirement**: The **Routes API (New)** and **Places API** strictly require a Google Cloud project with an **active billing account** linked. Even if you stay within the free tier, the API will return a `PERMISSION_DENIED` error if billing is not enabled.
*   **The $200 Monthly Credit**: Google provides a $200 monthly recurring credit for Maps Platform. This covers approximately:
    *   28,000 static map loads OR
    *   100,000 dynamic map loads OR
    *   40,000 basic route requests.
*   **Hard Quota Limits**: If you do not have billing enabled, you will encounter `ApiNotActivatedMapError` or `ROUTES_COMPUTE_ROUTES: PERMISSION_DENIED`.
*   **Usage Restrictions**: Without billing, advanced features like **Real-Time Traffic Layer** and **Optimized Routing** will be disabled or return empty results.

### 2. Firebase (Spark Plan vs. Blaze Plan)
*   **Firestore Quotas (Spark Plan)**:
    *   **Reads**: 50,000 per day.
    *   **Writes**: 20,000 per day.
    *   **Deletes**: 20,000 per day.
    *   **Storage**: 1 GiB total.
*   **Restriction**: If the daily read/write quota is exceeded, the app will throw a `Quota exceeded` error, and all real-time listeners will stop working until the quota resets the next day.
*   **Cloud Functions**: If you intend to add server-side triggers (e.g., automated SMS notifications), Firebase requires the **Blaze (Pay-as-you-go) Plan**, which also requires a linked billing account.

### 3. Gemini API (AI Studio)
*   **Rate Limits**: The free tier of Gemini 2.5 Flash has specific rate limits (RPM/RPD). Exceeding these will cause the ML Traffic Analysis to fail with a `429 Too Many Requests` status.
*   **Data Usage**: In the free tier, data sent to the model may be used by Google to improve its services. For privacy-sensitive medical data, a paid tier or specific enterprise agreement is recommended.

---

### 💻 Tech Stack
*   **Frontend**: React 18, TypeScript, Tailwind CSS
*   **Backend/Database**: Firebase Auth & Firestore
*   **AI/ML**: Google Gemini 2.5 Flash
*   **Maps**: Google Maps Platform (Routes, Maps, Places)
*   **Animations**: Framer Motion

---

### 📜 License
This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
