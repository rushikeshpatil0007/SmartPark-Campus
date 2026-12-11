from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from backend.app.services.simulation_service import ws_manager

router = APIRouter(tags=["WebSocket Updates"])

@router.websocket("/ws/live")
async def websocket_live_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        await websocket.send_json({
            "type": "CONNECTION_ESTABLISHED",
            "message": "Connected to Campus Smart Parking Live Event Stream"
        })
        while True:
            # Keep connection open, handle any incoming client messages
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)
