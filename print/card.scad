// Export "white" and "black" separately, then load them together as one
// multi-part object in Bambu Studio. Assign white and black filaments.
part = "preview"; // [preview,white,black]
qr_file = "gagcard-qr.svg";
width = 85.60;
height = 53.98;
thickness = 0.76;
corner_radius = 3.18;
inlay_depth = 0.20;
qr_size = 36;
$fn = 64;

module outline() {
    offset(r = corner_radius)
        square([width - 2 * corner_radius, height - 2 * corner_radius], center = true);
}

module hand() {
    // Round the silhouette without cutting into the wrist.
    scale(1.1)
        offset(r = 1.3)
            offset(delta = -1.3)
                polygon([
                    [-7,-17], [8,-17], [8,-12], [12,-5], [12,4],
                    [11,6], [8,6], [8,8], [6,10], [3,10],
                    [3,16], [1,18], [-1,18], [-3,16], [-3,5],
                    [-5,6], [-8,5], [-9,1], [-11,3], [-13,2],
                    [-14,-1], [-12,-6], [-7,-12]
                ]);
}

module back_qr() {
    // Viewed from below, the black modules read in the original orientation.
    // Join diagonal contacts so the extruded QR has a closed mesh.
    mirror([1,0,0])
        offset(delta = 0.02)
        resize([qr_size, qr_size])
            import(qr_file, center = true);
}

module black_inlays() {
    translate([0,0,thickness - inlay_depth])
        linear_extrude(inlay_depth) hand();
    linear_extrude(inlay_depth) back_qr();
}

module white_base() {
    difference() {
        linear_extrude(thickness) outline();
        translate([0,0,thickness - inlay_depth])
            linear_extrude(inlay_depth + 0.01) hand();
        translate([0,0,-0.01])
            linear_extrude(inlay_depth + 0.01) back_qr();
    }
}

if (part == "preview" || part == "white") color("white") white_base();
if (part == "preview" || part == "black") color("black") black_inlays();
