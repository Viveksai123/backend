import React, { useState } from "react";
import axios from "axios";

function UploadForm() {

  const [file, setFile] = useState(null);
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);

  const resetResult = () => setResult("");

  const buildFormData = () => {
    const formData = new FormData();
    formData.append("file", file);
    return formData;
  };

  const analyzeMedia = async () => {
    if (!file) {
      alert("Please select a file");
      return;
    }

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");

    if (!isImage && !isVideo) {
      setResult("Only image and video files can be analyzed.");
      return;
    }

    setLoading(true);
    resetResult();

    try {
      const endpoint = isImage
        ? "http://localhost:8000/ml/predict-image"
        : "http://localhost:8000/ml/predict-video";

      const res = await axios.post(endpoint, buildFormData());
      setResult(JSON.stringify(res.data, null, 2));
    } catch (err) {
      console.error(err);
      setResult(err?.response?.data?.detail || "Media analysis failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!file) {
      alert("Please select a file");
      return;
    }

    setLoading(true);
    resetResult();

    try {
      const res = await axios.post(
        "http://localhost:8000/submit",
        buildFormData()
      );

      setResult(JSON.stringify(res.data, null, 2));

    } catch (err) {
      console.error(err);
      setResult("Upload failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>

      <input
        type="file"
        onChange={(e) => setFile(e.target.files[0])}
      />

      <button type="submit" disabled={loading}>
        {loading ? "Working..." : "Upload Evidence"}
      </button>

      <button
        type="button"
        onClick={analyzeMedia}
        disabled={loading}
      >
        {loading ? "Working..." : "Analyze Image/Video"}
      </button>

      {result && (
        <div className="result">
          <pre>{result}</pre>
        </div>
      )}

    </form>
  );
}

export default UploadForm;
