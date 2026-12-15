/// Understands the measurement units the trader really uses (ml, l, g, kg,
/// pcs, pack) so that prices and stock can be compared and calculated
/// correctly, e.g. 250ml = 0.25 l, 1kg = 1000 g.
enum UnitFamily { volume, mass, count }

class Measure {
  /// The number as typed (250 in "250ml", 1 in "kg").
  final double amount;

  /// Canonical unit: ml, l, g, kg, pcs or pack.
  final String unit;
  const Measure(this.amount, this.unit);

  UnitFamily get family => UnitService.familyOf(unit);

  /// Size in the smallest unit of its family (ml, g or pcs).
  double get base => amount * UnitService.factor(unit);

  /// Text for a pack size: "250ml", "1kg", "12pcs".
  String get label => '${UnitService.num(amount)}$unit';

  /// Text for the unit that stock is counted in: "kg" when amount is 1,
  /// otherwise "x 250ml" (every counted piece is a 250ml pack).
  String get countLabel => amount == 1 ? unit : 'x ${UnitService.num(amount)}$unit';

  String get familyName {
    switch (family) {
      case UnitFamily.volume:
        return 'ujazo (ml / l)';
      case UnitFamily.mass:
        return 'uzito (g / kg)';
      case UnitFamily.count:
        return 'idadi (pcs / pack)';
    }
  }
}

class UnitService {
  static const _aliases = <String, String>{
    'ml': 'ml', 'mls': 'ml', 'milli': 'ml', 'mililita': 'ml', 'millilitre': 'ml', 'milliliter': 'ml',
    'l': 'l', 'lt': 'l', 'ltr': 'l', 'lita': 'l', 'litre': 'l', 'liter': 'l', 'litres': 'l', 'liters': 'l',
    'g': 'g', 'gm': 'g', 'gms': 'g', 'gr': 'g', 'gram': 'g', 'grams': 'g', 'gramu': 'g',
    'kg': 'kg', 'kgs': 'kg', 'kilo': 'kg', 'kilos': 'kg', 'kilogram': 'kg', 'kilograms': 'kg', 'kilogramu': 'kg',
    'pcs': 'pcs', 'pc': 'pcs', 'piece': 'pcs', 'pieces': 'pcs', 'kipande': 'pcs', 'vipande': 'pcs', 'unit': 'pcs', 'units': 'pcs',
    'pack': 'pack', 'packs': 'pack', 'pakiti': 'pack', 'pkt': 'pack', 'packet': 'pack', 'chupa': 'pack', 'bottle': 'pack',
  };

  static double factor(String unit) {
    switch (unit) {
      case 'l':
      case 'kg':
        return 1000;
      default:
        return 1;
    }
  }

  static UnitFamily familyOf(String unit) {
    switch (unit) {
      case 'ml':
      case 'l':
        return UnitFamily.volume;
      case 'g':
      case 'kg':
        return UnitFamily.mass;
      default:
        return UnitFamily.count;
    }
  }

  /// "250ml", "1 kg", "0.5L", "1,5kg", "kg" (= 1kg), "pack" ... or null.
  static Measure? parse(String? text) {
    if (text == null) return null;
    final m = RegExp(r'^\s*([0-9][0-9.,]*)?\s*([a-zA-Z]+)\s*$').firstMatch(text);
    if (m == null) return null;
    final unit = _aliases[m.group(2)!.toLowerCase()];
    if (unit == null) return null;
    var amount = 1.0;
    final raw = m.group(1);
    if (raw != null) {
      var s = raw;
      if (RegExp(r'^\d{1,3}(,\d{3})+(\.\d+)?$').hasMatch(s)) {
        s = s.replaceAll(',', ''); // 1,000 = one thousand
      } else {
        s = s.replaceAll(',', '.'); // 1,5 = one and a half
      }
      final v = double.tryParse(s);
      if (v == null) return null;
      amount = v;
    }
    if (amount <= 0) return null;
    return Measure(amount, unit);
  }

  /// Builds the most natural measure for [base] (smallest unit) of a family:
  /// 500 g stays 500g, 1500 g becomes 1.5kg, 250 ml stays 250ml.
  static Measure fromBase(double base, UnitFamily f) {
    switch (f) {
      case UnitFamily.volume:
        return base >= 1000 ? Measure(_clean(base / 1000), 'l') : Measure(_clean(base), 'ml');
      case UnitFamily.mass:
        return base >= 1000 ? Measure(_clean(base / 1000), 'kg') : Measure(_clean(base), 'g');
      case UnitFamily.count:
        return Measure(_clean(base), 'pcs');
    }
  }

  static double _clean(double v) => double.parse(v.toStringAsFixed(4));

  /// Quantity in smallest units shown naturally: 1800 ml -> "1.8 l".
  static String pretty(double base, UnitFamily f) {
    final m = fromBase(base, f);
    return '${num(m.amount)} ${m.unit}';
  }

  /// Plain number: no ".0" for whole numbers, no trailing zeros.
  static String num(double x) {
    if (x == x.roundToDouble()) return x.toStringAsFixed(0);
    var s = x.toStringAsFixed(2);
    if (s.endsWith('0')) s = s.substring(0, s.length - 1);
    return s;
  }
}
