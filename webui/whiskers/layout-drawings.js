// Geometry adapter for the existing Cambridge layout rules. Renderer-native
// Béziers remain curves; source paths and sequence IDs are retained alongside.
import { transformPoint, transformBox } from "./geometry.js";

export function layoutDrawings(evidence) {
  // Layout sees only what the clips leave showing: a hatch clipped to a small
  // shape must not widen its figure, and a fully clipped paint is not there.
  // Providers without clip evidence leave visibleBox undefined.
  const paths = evidence.paths
    .filter(
      (path) =>
        path.paint !== "endPath" && path.bbox && path.visibleBox !== null,
    )
    .map((path) => {
      const items = [];
      let current, first;
      for (const [op, ...values] of path.segments) {
        if (op === "M") current = first = transformPoint(values, path.matrix);
        else if (op === "L" && current) {
          const point = transformPoint(values, path.matrix);
          items.push(["l", current, point]);
          current = point;
        } else if (op === "C" && current) {
          const points = [0, 2, 4].map((index) =>
            transformPoint(values.slice(index, index + 2), path.matrix),
          );
          items.push(["c", current, ...points]);
          current = points[2];
        } else if (op === "Q" && current) {
          // Keep the quadratic explicitly; no line/rectangle approximation.
          const control = transformPoint(values.slice(0, 2), path.matrix),
            end = transformPoint(values.slice(2), path.matrix);
          items.push(["q", current, control, end]);
          current = end;
        } else if (op === "Z" && current && first) {
          if (current[0] !== first[0] || current[1] !== first[1])
            items.push(["l", current, first]);
          current = first;
        }
      }
      // Reconstitute the geometric rectangle primitive used by checkbox/grid
      // rules only for an exact closed four-sided axis-aligned contour.
      if (
        items.length === 4 &&
        items.every((item) => item[0] === "l") &&
        items.every((item, index) =>
          item[2].every(
            (value, axis) =>
              Math.abs(value - items[(index + 1) % 4][1][axis]) < 1e-6,
          ),
        ) &&
        items.every(
          ([, a, b]) =>
            Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) < 1e-6,
        )
      ) {
        items.splice(0, 4, ["re", path.bbox]);
      }
      const stroke = /stroke/i.test(path.paint),
        fill = /fill/i.test(path.paint);
      const expansion = Math.sqrt(
        Math.abs(
          path.matrix[0] * path.matrix[3] - path.matrix[1] * path.matrix[2],
        ),
      );
      const visible = path.visibleBox ?? path.bbox;
      return {
        ...path,
        bbox: visible,
        type: stroke && fill ? "fs" : stroke ? "s" : "f",
        items,
        width: path.lineWidth * expansion,
        rect: visible,
        source: path,
      };
    });
  const images = evidence.images
    .filter((image) => image.kind !== "clipImageMask")
    .map((image) => ({
      ...image,
      bbox:
        image.bbox ??
        transformBox([0, -image.height, image.width, 0], image.matrix),
    }));
  return { paths, images };
}
