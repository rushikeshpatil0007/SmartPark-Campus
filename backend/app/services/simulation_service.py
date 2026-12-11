import asyncio
import datetime
import random
from typing import List, Set
from fastapi import WebSocket
from sqlalchemy.orm import Session

from backend.app.database import SessionLocal
from backend.app.models.models import (
    VehicleSession, ParkingZone, ParkingSlot, AIDetectionEvent,
    OvercrowdingAlert, Camera
)
from backend.app.services.ai_service import AIService

class WebSocketManager:
    def __init__(self):
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict):
        dead_connections = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:
                dead_connections.append(connection)
        for dead in dead_connections:
            self.disconnect(dead)

ws_manager = WebSocketManager()

class SimulationService:
    def __init__(self):
        self.is_running = False
        self.task: asyncio.Task = None

    def start(self):
        if not self.is_running:
            self.is_running = True
            self.task = asyncio.create_task(self._simulation_loop())
            print("Campus Parking Simulation Service started.")

    def stop(self):
        self.is_running = False
        if self.task:
            self.task.cancel()
            self.task = None
        print("Campus Parking Simulation Service paused.")

    async def _simulation_loop(self):
        while self.is_running:
            try:
                await asyncio.sleep(8)  # tick every 8 seconds
                await self.tick_simulation()
            except asyncio.CancelledError:
                break
            except Exception as e:
                print(f"Simulation error: {e}")
                await asyncio.sleep(5)

    async def tick_simulation(self):
        db: Session = SessionLocal()
        try:
            # 50% chance entry, 50% chance exit
            action = random.choice(["ENTRY", "EXIT", "IDLE"])
            if action == "IDLE":
                return

            gates = ["North Gate A", "North Gate B", "South Gate", "Engineering Gate", "Admin VIP Gate"]
            selected_gate = random.choice(gates)

            if action == "ENTRY":
                # Find available slot
                available_slot = db.query(ParkingSlot).filter(
                    ParkingSlot.is_occupied == False,
                    ParkingSlot.is_reserved == False
                ).first()

                if available_slot:
                    zone = db.query(ParkingZone).filter(ParkingZone.id == available_slot.zone_id).first()
                    sim_detection = AIService.generate_simulated_detection(
                        camera_name=f"ANPR-{selected_gate}",
                        gate=selected_gate
                    )
                    plate = sim_detection["plate_number"]
                    vtype = sim_detection["vehicle_type"]

                    # Mark slot occupied
                    available_slot.is_occupied = True
                    available_slot.current_plate = plate
                    available_slot.last_status_change = datetime.datetime.utcnow()

                    # Create AI Detection Event explicitly marked is_simulated=True
                    det_event = AIDetectionEvent(
                        timestamp=datetime.datetime.utcnow(),
                        gate_name=selected_gate,
                        detected_plate=plate,
                        raw_plate_ocr=plate,
                        confidence_score=sim_detection["confidence"],
                        vehicle_type=vtype,
                        bounding_box=str(sim_detection["bounding_box"]),
                        is_simulated=True,  # STRICT REQUIREMENT
                        review_status="VERIFIED"
                    )
                    db.add(det_event)

                    # Create Vehicle Session
                    session_code = f"SES-{datetime.datetime.utcnow().strftime('%y%m%d%H%M')}-{random.randint(100, 999)}"
                    new_session = VehicleSession(
                        session_code=session_code,
                        plate_number=plate,
                        vehicle_type=vtype,
                        entry_time=datetime.datetime.utcnow(),
                        entry_gate=selected_gate,
                        zone_id=zone.id if zone else None,
                        slot_id=available_slot.id,
                        status="ACTIVE",
                        is_simulated=True,  # STRICT REQUIREMENT
                        payment_status="PENDING",
                        notes="Simulated campus vehicle entry"
                    )
                    db.add(new_session)
                    db.commit()

                    # Check occupancy threshold for alerts
                    if zone:
                        occupied_in_zone = db.query(ParkingSlot).filter(
                            ParkingSlot.zone_id == zone.id,
                            ParkingSlot.is_occupied == True
                        ).count()
                        occ_pct = (occupied_in_zone / zone.total_capacity) * 100 if zone.total_capacity > 0 else 0

                        if occ_pct >= zone.critical_threshold_pct:
                            # Trigger Overcrowding alert
                            alert = OvercrowdingAlert(
                                zone_id=zone.id,
                                alert_level="CRITICAL",
                                current_occupancy_pct=round(occ_pct, 1),
                                message=f"CRITICAL OVERCROWDING: {zone.name} is at {occ_pct:.1f}% capacity!",
                                is_active=True,
                                triggered_at=datetime.datetime.utcnow()
                            )
                            db.add(alert)
                            db.commit()

                    # Broadcast live update
                    await ws_manager.broadcast({
                        "type": "VEHICLE_ENTRY",
                        "data": {
                            "plate_number": plate,
                            "vehicle_type": vtype,
                            "gate": selected_gate,
                            "slot": available_slot.slot_number,
                            "zone": zone.name if zone else "Unknown",
                            "is_simulated": True,
                            "timestamp": datetime.datetime.utcnow().isoformat()
                        }
                    })

            elif action == "EXIT":
                # Find an active simulated session
                active_session = db.query(VehicleSession).filter(
                    VehicleSession.status == "ACTIVE",
                    VehicleSession.is_simulated == True
                ).first()

                if active_session:
                    now = datetime.datetime.utcnow()
                    duration = max(5, int((now - active_session.entry_time).total_seconds() / 60))
                    hourly_rate = 20.0
                    if active_session.zone:
                        hourly_rate = active_session.zone.hourly_rate
                    hours = max(1, (duration + 59) // 60)
                    fee = hours * hourly_rate

                    active_session.status = "COMPLETED"
                    active_session.exit_time = now
                    active_session.exit_gate = selected_gate
                    active_session.duration_minutes = duration
                    active_session.fee_amount = fee
                    active_session.payment_status = "PAID"

                    if active_session.slot:
                        active_session.slot.is_occupied = False
                        active_session.slot.current_plate = None
                        active_session.slot.last_status_change = now

                    db.commit()

                    await ws_manager.broadcast({
                        "type": "VEHICLE_EXIT",
                        "data": {
                            "plate_number": active_session.plate_number,
                            "exit_gate": selected_gate,
                            "duration_minutes": duration,
                            "fee_amount": fee,
                            "is_simulated": True,
                            "timestamp": now.isoformat()
                        }
                    })

        except Exception as err:
            db.rollback()
            print(f"Error executing simulation step: {err}")
        finally:
            db.close()

simulation_service = SimulationService()
