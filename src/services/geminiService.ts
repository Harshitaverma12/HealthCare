import { GoogleGenAI } from "@google/genai";
import { Severity } from "../types";

async function callGeminiProxy(payload: any) {
  const response = await fetch('/api/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error || 'Failed to call Gemini proxy');
  }

  return response.json();
}

export async function reverseGeocode(lat: number, lng: number) {
  try {
    const data = await callGeminiProxy({
      model: "gemini-3-flash-preview",
      contents: [{
        role: 'user',
        parts: [{
          text: `Convert these coordinates to a readable address or location name: Latitude ${lat}, Longitude ${lng}. 
      Just return the address string, nothing else.`
        }]
      }],
      config: {
        tools: [{ googleSearch: {} }]
      }
    });

    const text = data.text;
    if (!text) {
      throw new Error("No text returned from Gemini");
    }
    return text.trim();
  } catch (error) {
    console.error("Error reverse geocoding:", error);
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
}

export async function findNearbyHospitals(lat: number, lng: number) {
  try {
    const data = await callGeminiProxy({
      model: "gemini-3-flash-preview",
      contents: [{
        role: 'user',
        parts: [{
          text: `Find the 5 nearest hospitals to these coordinates: Latitude ${lat}, Longitude ${lng}. 
      For each hospital, provide:
      1. Name
      2. Address
      3. Emergency Phone Number
      
      Return the data as a JSON array of objects with keys: name, address, phone.`
        }]
      }],
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json"
      }
    });

    const text = data.text;
    if (!text) {
      return [];
    }
    return JSON.parse(text);
  } catch (error) {
    console.error("Error finding hospitals:", error);
    return [];
  }
}

export async function getFastestRoute(currentLocation: string, destination: string, severity: Severity) {
  try {
    const currentTime = new Date().toLocaleTimeString();
    const currentDay = new Date().toLocaleDateString('en-US', { weekday: 'long' });

    const data = await callGeminiProxy({
      model: "gemini-2.5-flash",
      contents: [{
        role: 'user',
        parts: [{
          text: `You are an Advanced ML Traffic Analysis Engine for Emergency Services.
      
      TASK: Find the absolute most suitable and fastest route for an ambulance.
      
      INPUT DATA:
      - Current Location: ${currentLocation}
      - Destination: ${destination}
      - Current Time: ${currentTime}
      - Current Day: ${currentDay}
      - Emergency Severity: ${severity}
      
      ANALYSIS REQUIREMENTS:
      1. Use Google Maps to find the most suitable path considering current traffic.
      2. Analyze historical patterns for ${currentDay} at ${currentTime}.
      3. Prioritize routes that allow for emergency vehicle maneuvers.
      
      OUTPUT:
      - Provide a brief analysis summary.
      - Provide the optimized route steps.`
        }]
      }],
      config: {
        tools: [{ googleMaps: {} }],
      }
    });

    const advice = data.text || "No analysis summary available.";
    const mapsUrl = data.candidates?.[0]?.groundingMetadata?.groundingChunks?.find((c: any) => c.maps?.uri)?.maps?.uri;

    return { advice, mapsUrl };
  } catch (error) {
    console.error("Error getting route:", error);
    return { 
      advice: "Could not calculate optimized route. Please use standard GPS for immediate navigation.",
      mapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
    };
  }
}
