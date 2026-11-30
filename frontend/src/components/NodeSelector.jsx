export default function NodeSelector({ nodes, value, onChange }) {
  return (
    <label className="selector">
      Node
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {nodes.map((node) => (
          <option key={node.id} value={node.id}>
            {node.name} ({node.deviceType})
          </option>
        ))}
      </select>
    </label>
  );
}
