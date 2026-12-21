"""Shared Matrice 4T geometry, in mm (forward, left, up). Ground at z=0."""
import math

# Leave clearance between the full swept discs, including the swept tips.
MOTORS = {
    "fl": ((151, 176, 112), (61, 40, 94), "ccw"),
    "fr": ((151, -176, 112), (61, -40, 94), "cw"),
    "rl": ((-151, 174.5, 67), (-83, 37, 58), "cw"),
    "rr": ((-151, -174.5, 67), (-83, -37, 58), "ccw"),
}
HUB = 22
RADIUS = 137
RTK = -27


def motors(folded):
    """Fold the high front pair aft and the lower rear pair forward."""
    if not folded:
        return MOTORS
    stowed = {}
    for key, ((u, x, z), hinge, spin) in MOTORS.items():
        # Drop the rear hubs so their folded blades clear the upper arms.
        pos = (-99 if u > 0 else 68, math.copysign(65, x), z if u > 0 else z-15)
        stowed[key] = (pos, hinge, spin)
    return stowed


def airframe(band, detailed=False, folded=False):
    """Emit closed rings to either the item palette or the animated flight model."""
    def box(mat, u0, u1, x, width, bottom, top):
        band(mat, [[(u, x+dx, z) for dx, z in ((-width/2, bottom), (width/2, bottom),
                                               (width/2, top), (-width/2, top))] for u in (u0, u1)])

    def drum(mat, u, x, z, radius, length, sides, forward=False):
        n = 16 if detailed else sides
        circle = [(radius*math.cos(math.tau*i/n), radius*math.sin(math.tau*i/n)) for i in range(n)]
        band(mat, [[(u+h, x+a, z+b) if forward else (u+a, x+b, z+h) for a, b in circle]
                   for h in (0, length)])

    def section(u, w, lo, hi):
        return [(u, x*w, z) for x, z in [(-.72, lo), (.72, lo), (1, lo+15), (1, hi-11),
                                         (.72, hi), (-.72, hi), (-1, hi-11), (-1, lo+15)]]

    band("shell", [section(-146, 32, 54, 96), section(-89, 44, 44, 108),
                   section(46, 47, 43, 115), section(91, 44, 75, 117), section(116, 39, 87, 112)])
    box("battery", -146, -6, 0, 63, 76, 113)
    drum("shell", RTK, 0, 111, 29, 22, 8)
    for side in (-1, 1):
        drum("glass", 106, side*35, 100, 9, 12, 5, True)
    # The 4T head has three rows of optics, with a narrow lower window.
    box("dark", 77, 105, 0, 30, 65, 88)
    outline = [(-31, 6), (31, 6), (39, 15), (39, 67),
               (31, 76), (-31, 76), (-39, 67), (-39, 15)]
    band("battery", [[(u, x, z) for x, z in outline] for u in (80, 134)])
    for x, z, r in ((19, 61, 10), (-17, 39, 12), (-21, 17, 6)):
        if detailed:
            drum("battery", 133, x, z, r+2, 4, 8, True)
        drum("glass", 134, x, z, r, 6, 4, True)
    for x, z, w, h in ((-14, 62, 26, 14), (17, 38, 24, 20), (10, 17, 36, 9)):
        if detailed:
            box("battery", 133, 137, x, w+4, z-h/2-2, z+h/2+2)
        box("glass", 134, 139, x, w, z-h/2, z+h/2)

    for key, ((u, x, z), (u0, x0, z0), _) in motors(folded).items():
        side = 1 if x > 0 else -1
        # Shallow tapered arms, with the broad edge facing the airflow.
        # Keep the arm section perpendicular to the hinge-to-motor line.
        length = math.hypot(x-x0, u-u0)
        du, dx = (x-x0)/length, (u0-u)/length
        band("shell", [[(a+du*d, b+dx*d, h+dh) for d, dh in ((-w, -8), (w, -8), (w, 8), (-w, 8))]
                       for a, b, h, w in ((u0, x0, z0, 13), (u, x, z-8, 11))])
        drum("shell", u, x, z-18, 18, 20, 6)
        drum("dark", u, x, z+2, 15, HUB-2, 5)
        # Front and rear landing fins end on the same plane.
        band("shell", [[(u+du, x+side*dx, h) for du, dx in
                        ((-w, -4), (w, -4), (w, 4), (-w, 4))]
                       for h, w in ((z-16, 14), (0, 6))])
        front = key[0] == "f"
        box("lamp_red" if front else "lamp_green", u+(13 if front else -19),
            u+(19 if front else -13), x, 12, z-14, z-8)
        if detailed:
            drum("battery", u0, x0, z0-10, 17, 22, 8)
            drum("battery", u, x, z+HUB, 9, 6, 8)
            box("dark", u-7, u+7, x, 9, 0, 5)
