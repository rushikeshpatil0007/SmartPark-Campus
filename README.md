# 🚗 SmartPark Campus
### AI-Powered Smart Parking Management System for College Campuses

<p align="center">
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=white" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?style=for-the-badge&logo=python&logoColor=white" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" />
  <img src="https://img.shields.io/badge/OpenCV-5C3EE8?style=for-the-badge&logo=opencv&logoColor=white" />
</p>

<p align="center">
  <a href="https://smart-parking-managment-system.vercel.app/dashboard">
    <img src="https://img.shields.io/badge/Live_Demo-Open_SmartPark-00C853?style=for-the-badge&logo=vercel&logoColor=white" />
  </a>
  <a href="https://github.com/rushikeshpatil0007/SmartPark-Campus">
    <img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github&logoColor=white" />
  </a>
</p>

> **Project:** Smart Campus Parking Management System  
> **Developer:** Rushikesh Shirsath  
> **College:** Trinity College of Engineering and Research, Pune  
> **Department:** Information Technology

---

## 📖 About the Project

**SmartPark Campus** is a web-based smart parking management system designed to improve vehicle parking operations in college campuses. It brings parking slot management, vehicle entry and exit records, AI-assisted number plate detection, live parking visibility, congestion monitoring and administrative reporting into one platform.

The system is designed for students, faculty members, visitors and campus security teams. It helps administrators monitor parking availability, manage campus zones, review vehicle activity and make informed decisions using dashboards and reports.

The project also includes simulation and testing support so that key workflows can be demonstrated in a development environment.

---

## 🎯 Project Objectives

- Digitize vehicle entry and exit management on campus.
- Display parking slot availability across campus zones.
- Assist vehicle identification using image processing and ANPR.
- Improve visibility of traffic congestion and parking utilization.
- Support priority parking and authorized reservations.
- Provide security teams with operational alerts and audit records.
- Generate downloadable reports for campus administration.

---

## ✨ Key Features

| Feature | Description |
|---|---|
| 📊 Dashboard | View parking capacity, occupancy, availability and activity summaries. |
| 🗺️ Live Parking Map | Explore campus parking zones and slot status. |
| 🚘 Vehicle Entry & Exit | Maintain active and historical parking sessions. |
| 🤖 AI Detection & ANPR | Process vehicle images, locate number plates and support OCR verification. |
| 🚦 Congestion Analytics | Monitor gate queues, occupancy thresholds and demand estimates. |
| 🚪 Smart Exit Management | Prepare zone-based exit recommendations for staff review. |
| 📹 CCTV Monitoring | View camera health and related operational status. |
| 🆘 Lost Vehicle Assistance | Submit and manage parking-location and lost-item assistance tickets. |
| 🅿️ Priority Parking | Manage accessible, emergency, faculty, visitor and general categories. |
| 🔔 Overcrowding Alerts | Display alerts when configured occupancy thresholds are reached. |
| 🔧 Device Health | Track supported parking devices and maintenance tickets. |
| 📈 Reports & Analytics | Export parking reports in CSV, Excel and PDF formats. |
| 👥 User & Role Management | Support Admin, Security, Faculty and Student roles. |
| 🧾 Audit Logs | Keep records of important administrative and security actions. |

---

## 🔄 How SmartPark Campus Works

```mermaid
flowchart TD
    A[Vehicle Arrives at Campus] --> B[Entry Gate / Vehicle Detection]
    B --> C[ANPR and Plate Verification]
    C --> D[Check Vehicle Registration]
    D --> E[Create Parking Session]
    E --> F[Assign or Update Parking Slot]
    F --> G[Update Live Dashboard and Parking Map]
    G --> H[Monitor Occupancy and Congestion]
    H --> I[Vehicle Exit Request]
    I --> J[Verify Session and Exit]
    J --> K[Close Parking Session]
    K --> L[Update Reports and Analytics]
```

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    U[Campus Users and Security Staff] --> FE[React Frontend]
    FE --> API[FastAPI Backend]
    FE <--> WS[WebSocket Updates]
    API --> DB[(PostgreSQL / SQLite)]
    API --> AI[OpenCV and ANPR Services]
    API --> REP[CSV / Excel / PDF Reporting]
    API --> AUTH[Authentication and Role Permissions]
    WS --> FE
```

---

## 🛠️ Technology Stack

### Frontend
- React 18
- TypeScript
- Tailwind CSS
- Lucide Icons
- Recharts

### Backend
- Python 3.12
- FastAPI
- SQLAlchemy ORM
- Uvicorn
- WebSockets

### Database
- PostgreSQL
- SQLite local-development fallback

### AI and Image Processing
- OpenCV
- ANPR provider architecture
- OCR character segmentation and confidence scoring

### Reporting and Development
- CSV, OpenPyXL and ReportLab
- Docker and Docker Compose
- Git and GitHub
- Vercel (frontend deployment)

---

## 🧩 Main Application Modules

1. **Overview Dashboard** — campus parking capacity, current occupancy, gate activity and charts.
2. **Parking Map & Zones** — zone-wise parking bays with filters and slot status.
3. **Vehicle Sessions** — vehicle entry, exit, session history and search.
4. **Slot Management** — create and update bays, categories and occupancy.
5. **AI Detection & ANPR** — vehicle classification, plate localization and verification workflow.
6. **Congestion Analytics** — queue monitoring, occupancy levels and demand forecasts.
7. **Smart Exit** — staff-reviewed exit sequencing recommendations.
8. **CCTV Monitoring** — camera health, stream status and access controls.
9. **Assistance Portal** — lost-key, forgotten-location and vehicle assistance tickets.
10. **Priority Parking** — controlled parking categories and reservations.
11. **Alerts & Device Health** — overcrowding notifications and hardware issue tracking.
12. **Reports & User Management** — downloadable reports, roles and audit history.

---

## 📂 Project Structure

The repository is organized into frontend and backend application areas, along with deployment and dependency configuration.

```text
SmartPark-Campus/
├── backend/
│   ├── app/
│   └── tests/
├── frontend/
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── run.py
├── build.sh
├── netlify.toml
├── render.yaml
├── vercel.json
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

Install the following tools:

- Python 3.10 or newer
- Node.js 18 or newer and npm
- Git
- (Optional) Docker Desktop

### 1. Clone the repository

```bash
git clone https://github.com/rushikeshpatil0007/SmartPark-Campus.git
cd SmartPark-Campus
```

### 2. Create and activate a Python virtual environment

**Windows PowerShell**
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
```

**macOS / Linux**
```bash
python3 -m venv venv
source venv/bin/activate
```

### 3. Install backend dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure environment variables

Copy the example configuration file and update the values required by your environment.

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux**
```bash
cp .env.example .env
```

Do not commit your real `.env` file, passwords, API keys or production secrets to GitHub.

### 5. Install frontend dependencies

```bash
cd frontend
npm install
cd ..
```

### 6. Run the application

For the unified local application:

```bash
python run.py
```

Open **http://127.0.0.1:8000** in your browser. API documentation is available at **http://127.0.0.1:8000/docs** when the backend is running.

For frontend development with hot reload, open a separate terminal:

```bash
cd frontend
npm run dev
```

Use the development URL printed by Vite in the terminal.

---

## 🧪 Testing

The repository includes backend test modules for key application areas, including:

- Traffic and smart-exit workflows
- ANPR and vehicle verification
- Assistance and priority parking
- CCTV and device-health functionality
- General backend integration

Run the relevant test scripts from the project root using the commands documented in the source files and project setup.

---

## 🔐 Security Notes

- Keep real credentials and secret keys in local environment variables.
- Never upload `.env`, database files, private camera credentials or personal records.
- Change any sample or seeded login credentials before using the application outside a local demo.
- Restrict CCTV and sensitive vehicle information to authorized roles.
- Treat simulated detections and sample data as demonstrations, not verified real-world events.

---

## 🌐 Live Demo

**SmartPark Campus Dashboard:**  
https://smart-parking-managment-system.vercel.app/dashboard

**GitHub Repository:**  
https://github.com/rushikeshpatil0007/SmartPark-Campus

---

## 👨‍💻 About the Developer

<p align="center">
  <img src="https://img.shields.io/badge/Developer-Rushikesh%20Shirsath-0A66C2?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Branch-Information%20Technology-6A5ACD?style=for-the-badge" />
</p>

Hi! I'm **Rushikesh Shirsath**, an Information Technology student at **Trinity College of Engineering and Research, Pune**. I am interested in software development, web technologies and building practical solutions to real-world problems.

**Connect with me:**

- GitHub: [@rushikeshpatil0007](https://github.com/rushikeshpatil0007)
- LinkedIn: [Rushikesh Shirsath](https://www.linkedin.com/in/rushikesh-shirsath-17ba553a0/)

---

## ⭐ Support

If you find this project interesting, consider giving the repository a star ⭐. Feedback and suggestions are welcome!

<p align="center">
  <b>SmartPark Campus — Making Campus Parking Smarter.</b>
</p>
