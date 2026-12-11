import cv2
import numpy as np
import base64
import time
import random
from typing import Dict, Any, List, Optional
from backend.app.services.anpr.base import BaseANPRProvider, ANPRDetectionResult

class MockANPRProvider(BaseANPRProvider):
    """
    Mock ANPR Provider for local development, automated testing, and simulated gate runs
    when physical CCTV cameras or GPU hardware are unavailable.
    
    STRICT REQUIREMENT: Always tags detections with is_simulated=True and provider_name="mock_anpr".
    """

    REGISTERED_SAMPLE_PLATES = [
        ("KA01MJ7788", "CAR", 0.96),
        ("DL03XY1199", "CAR", 0.94),
        ("MH12AB4920", "SUV", 0.95),
        ("TN07EF3344", "MOTORCYCLE", 0.91),
        ("TS09KL5566", "EV", 0.97),
        ("KA05MC2841", "CAR", 0.93),
        ("DL01CA9912", "BUS", 0.92),
    ]

    LOW_CONFIDENCE_SAMPLE_PLATES = [
        ("KA01M?778?", "CAR", 0.68),
        ("MH12??4920", "SUV", 0.64),
        ("UNKNOWN-01", "CAR", 0.58),
        ("DL03X#1199", "CAR", 0.71),
    ]

    @property
    def provider_name(self) -> str:
        return "mock_anpr"

    @property
    def is_available(self) -> bool:
        return True

    def process_frame(
        self,
        image_bytes: Optional[bytes] = None,
        confidence_threshold: float = 0.85,
        force_low_confidence: bool = False,
        plate_number: Optional[str] = None,
        vehicle_type: Optional[str] = None,
        **kwargs
    ) -> ANPRDetectionResult:
        start_time = time.time()

        if force_low_confidence:
            sample = random.choice(self.LOW_CONFIDENCE_SAMPLE_PLATES)
            plate = plate_number or sample[0]
            vtype = vehicle_type or sample[1]
            confidence = sample[2]
        else:
            sample = random.choice(self.REGISTERED_SAMPLE_PLATES)
            plate = plate_number or sample[0]
            vtype = vehicle_type or sample[1]
            confidence = round(random.uniform(0.89, 0.98), 3)

        # Generate synthetic visualization images using OpenCV canvas
        canvas = np.zeros((480, 640, 3), dtype=np.uint8)
        # Background dark campus roadway
        canvas[:] = (35, 40, 48)

        # Road lines
        cv2.line(canvas, (100, 470), (250, 200), (80, 85, 95), 2)
        cv2.line(canvas, (540, 470), (390, 200), (80, 85, 95), 2)

        # Vehicle bounding box (x, y, w, h)
        vx, vy, vw, vh = 160, 140, 320, 260
        v_box = {"x": vx, "y": vy, "width": vw, "height": vh}
        cv2.rectangle(canvas, (vx, vy), (vx + vw, vy + vh), (255, 180, 0), 2)
        cv2.putText(canvas, f"SIMULATED VEHICLE: {vtype}", (vx, vy - 10),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 180, 0), 2)

        # Plate bounding box inside vehicle
        px, py, pw, ph = 230, 310, 180, 50
        p_box = {"x": px, "y": py, "width": pw, "height": ph}
        
        passed = confidence >= confidence_threshold
        box_color = (0, 255, 0) if passed else (0, 165, 255)
        cv2.rectangle(canvas, (px, py), (px + pw, py + ph), box_color, 2)
        
        # Draw plate canvas
        plate_canvas = np.full((ph, pw, 3), 245, dtype=np.uint8)
        cv2.rectangle(plate_canvas, (0, 0), (pw - 1, ph - 1), (20, 20, 20), 2)
        # IND strip
        cv2.rectangle(plate_canvas, (2, 2), (25, ph - 3), (200, 100, 0), -1)
        cv2.putText(plate_canvas, plate, (32, int(ph * 0.7)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.75, (10, 10, 10), 2)

        # Blit plate onto canvas
        canvas[py:py + ph, px:px + pw] = plate_canvas

        status_tag = "VERIFIED" if passed else "PENDING_VERIFICATION (LOW CONF)"
        label = f"PLATE: {plate} [{confidence*100:.1f}%] - {status_tag}"
        cv2.putText(canvas, label, (px - 20, py - 12),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, box_color, 2)

        # Explicit simulation banner across bottom
        cv2.rectangle(canvas, (0, 445), (640, 480), (20, 20, 120), -1)
        cv2.putText(canvas, f"[SIMULATED HARNESS] Mock ANPR Provider | No Hardware Required",
                    (15, 468), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (255, 255, 255), 1)

        # Base64 encodings
        annotated_b64 = self._to_base64(canvas)
        cropped_b64 = self._to_base64(plate_canvas)

        proc_time = round((time.time() - start_time) * 1000 + random.uniform(20.0, 45.0), 2)

        return ANPRDetectionResult(
            detected=True,
            plate_number=plate,
            raw_ocr_text=plate,
            vehicle_type=vtype,
            confidence=round(confidence, 3),
            bounding_box=v_box,
            plate_box=p_box,
            annotated_image_base64=annotated_b64,
            cropped_plate_base64=cropped_b64,
            is_simulated=True,  # STRICT REQUIREMENT: marked as simulated
            provider_name=self.provider_name,
            processing_time_ms=proc_time,
            character_confidences=[confidence] * len(plate),
            metadata={"simulated_harness": True, "forced_low_conf": force_low_confidence}
        )

    def _to_base64(self, img: np.ndarray) -> str:
        success, buf = cv2.imencode('.jpg', img)
        if not success:
            return ""
        return "data:image/jpeg;base64," + base64.b64encode(buf).decode('utf-8')
