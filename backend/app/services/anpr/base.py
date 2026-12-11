from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional, Dict, Any, List

@dataclass
class ANPRDetectionResult:
    detected: bool
    plate_number: str
    raw_ocr_text: str
    vehicle_type: str  # CAR, MOTORCYCLE, BUS, SUV, TRUCK, EV
    confidence: float  # 0.0 to 1.0
    bounding_box: Dict[str, int]  # x, y, width, height of vehicle
    plate_box: Dict[str, int]     # x, y, width, height of plate
    annotated_image_base64: Optional[str] = None
    cropped_plate_base64: Optional[str] = None
    is_simulated: bool = False
    provider_name: str = "opencv_anpr"
    processing_time_ms: float = 0.0
    character_confidences: List[float] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)

class BaseANPRProvider(ABC):
    """
    Abstract interface for Automatic Number Plate Recognition & Vehicle Detection providers.
    Supports pluggable real CV engines (e.g., OpenCV, YOLO + EasyOCR/Tesseract)
    and mock providers for local development without physical cameras.
    """
    
    @property
    @abstractmethod
    def provider_name(self) -> str:
        pass

    @property
    @abstractmethod
    def is_available(self) -> bool:
        pass

    @abstractmethod
    def process_frame(
        self,
        image_bytes: bytes,
        confidence_threshold: float = 0.85,
        **kwargs
    ) -> ANPRDetectionResult:
        """
        Process a single image frame (from camera snapshot or file upload).
        Returns structured detection result with cropped plate region and confidence.
        """
        pass
